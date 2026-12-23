import io
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from nolimitsai_mcp.server import Server, serve_stdio  # noqa: E402


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.server = Server()

    def _request(self, method, params=None, request_id=1):
        message = {"jsonrpc": "2.0", "id": request_id, "method": method}
        if params is not None:
            message["params"] = params
        return self.server.handle_message(message)

    def test_initialize_marks_mcp_subset_status(self):
        response = self._request("initialize", {"protocolVersion": "2025-03-26"})
        result = response["result"]
        self.assertEqual(result["protocolVersion"], "2025-03-26")
        self.assertIn("tools", result["capabilities"])
        status = result["serverInfo"]["implementationStatus"]
        self.assertIn("MCP-compatible subset", status)
        self.assertIn("not against an official MCP client", status)
        self.assertTrue(result["serverInfo"]["commercialInterest"])

    def test_initialize_fallback_protocol_version(self):
        response = self._request("initialize", {"protocolVersion": "1999-01-01"})
        self.assertEqual(response["result"]["protocolVersion"], "2025-03-26")

    def test_initialized_notification_has_no_response(self):
        self.assertIsNone(self.server.handle_message(
            {"jsonrpc": "2.0", "method": "notifications/initialized"}))
        self.assertTrue(self.server.initialized)

    def test_tools_list(self):
        response = self._request("tools/list")
        names = {tool["name"] for tool in response["result"]["tools"]}
        self.assertEqual(names, {"list_models", "get_model", "list_scenarios", "scenario_costs"})

    def test_tools_call_get_model(self):
        response = self._request("tools/call", {"name": "get_model", "arguments": {"model_id": "gpt-6-astra"}})
        self.assertFalse(response["result"]["isError"])
        self.assertEqual(response["result"]["structuredContent"]["id"], "gpt-6-astra")
        text = response["result"]["content"][0]["text"]
        self.assertEqual(json.loads(text)["id"], "gpt-6-astra")

    def test_tools_call_unknown_model_is_error_result(self):
        response = self._request("tools/call", {"name": "get_model", "arguments": {"model_id": "nope"}})
        self.assertTrue(response["result"]["isError"])
        self.assertIn("unknown model_id", response["result"]["structuredContent"]["error"])

    def test_tools_call_scenario_costs(self):
        response = self._request(
            "tools/call",
            {"name": "scenario_costs", "arguments": {"scenario_id": "short_chat", "model_id": "gpt-6-astra"}},
        )
        payload = response["result"]["structuredContent"]
        self.assertEqual(payload["estimate_count"], 1)
        self.assertIn("token_assumptions", payload)

    def test_unknown_method(self):
        response = self._request("bogus/method")
        self.assertEqual(response["error"]["code"], -32601)

    def test_ping(self):
        self.assertEqual(self._request("ping")["result"], {})

    def test_malformed_requests(self):
        self.assertEqual(self.server.handle_message("not an object")["error"]["code"], -32600)
        self.assertEqual(self.server.handle_message({})["error"]["code"], -32600)
        self.assertEqual(
            self.server.handle_message({"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": []})["error"]["code"],
            -32602,
        )

    def test_serve_stdio_round_trip(self):
        stdin = io.StringIO(
            "\n".join(
                [
                    json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26"}}),
                    "not json at all",
                    json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
                    json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "list_scenarios"}}),
                    "",
                ]
            )
            + "\n"
        )
        stdout = io.StringIO()
        serve_stdio(stdin=stdin, stdout=stdout)
        lines = [json.loads(line) for line in stdout.getvalue().splitlines()]
        self.assertEqual(lines[0]["result"]["protocolVersion"], "2025-03-26")
        self.assertEqual(lines[1]["error"]["code"], -32700)
        self.assertEqual(lines[2]["result"]["structuredContent"].__len__(), 6)


if __name__ == "__main__":
    unittest.main()