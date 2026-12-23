import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"

from nolimitsai_mcp.cli import build_parser, main  # noqa: E402


def run_cli(*args):
    result = subprocess.run(
        [sys.executable, "-m", "nolimitsai_mcp", *args],
        cwd=str(ROOT),
        env={"PYTHONPATH": str(SRC), "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
    )
    return result


class CliTest(unittest.TestCase):
    def test_list_models_emits_json(self):
        result = run_cli("list-models", "--family", "deepseek")
        self.assertEqual(result.returncode, 0, result.stderr)
        payload = json.loads(result.stdout)
        self.assertGreater(payload["result_count"], 0)
        self.assertTrue(all(m["family"] == "deepseek" for m in payload["results"]))

    def test_get_model_unknown_exits_nonzero(self):
        result = run_cli("get-model", "definitely-not-a-model")
        self.assertEqual(result.returncode, 1)
        self.assertIn("unknown model_id", json.loads(result.stderr)["error"])

    def test_scenario_costs_includes_token_assumptions(self):
        result = run_cli("scenario-costs", "--scenario", "short_chat", "--model", "gpt-6-astra")
        self.assertEqual(result.returncode, 0, result.stderr)
        payload = json.loads(result.stdout)
        self.assertEqual(payload["token_assumptions"], {"input_tokens": 700, "cached_input_tokens": 0, "output_tokens": 350})
        self.assertEqual(payload["estimate_count"], 1)

    def test_serve_subcommand_round_trip(self):
        request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}) + "\n"
        result = subprocess.run(
            [sys.executable, "-m", "nolimitsai_mcp", "serve"],
            input=request,
            cwd=str(ROOT),
            env={"PYTHONPATH": str(SRC), "PATH": "/usr/bin:/bin"},
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        response = json.loads(result.stdout)
        self.assertEqual(len(response["result"]["tools"]), 4)

    def test_parser_requires_command(self):
        parser = build_parser()
        with self.assertRaises(SystemExit):
            parser.parse_args([])


if __name__ == "__main__":
    unittest.main()