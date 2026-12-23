#!/usr/bin/env python3
import csv
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("scenarios", ROOT / "packages/graph/build_scenarios.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ScenarioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.graph = json.loads((ROOT / "data/graph.json").read_text())
        cls.output = json.loads((ROOT / "data/workload-costs.json").read_text())
        with (ROOT / "data/workload-costs.csv").open() as handle:
            cls.rows = list(csv.DictReader(handle))

    def test_full_cross_product(self):
        expected = len(self.graph["models"]) * len(MODULE.SCENARIOS)
        self.assertEqual(len(self.output["estimates"]), expected)
        self.assertEqual(len(self.rows), expected)

    def test_tier_boundary(self):
        model = next(m for m in self.graph["models"] if m["id"] == "gpt-6-astra")
        low = MODULE.select_tier(model["pricing_tiers"], 272000)
        high = MODULE.select_tier(model["pricing_tiers"], 272001)
        self.assertEqual(low["minimum_prompt_tokens"], 0)
        self.assertEqual(high["minimum_prompt_tokens"], 272001)
        self.assertNotEqual(low["input_per_million"], high["input_per_million"])

    def test_short_chat_arithmetic(self):
        model = next(m for m in self.graph["models"] if m["id"] == "gpt-6-astra")
        scenario = next(s for s in MODULE.SCENARIOS if s["id"] == "short_chat")
        result = MODULE.estimate(model, scenario)
        expected = (700 * 0.75 + 350 * 0.75) / 1_000_000
        self.assertAlmostEqual(result["cost_per_request_usd"], expected)
        self.assertAlmostEqual(result["cost_per_1000_requests_usd"], expected * 1000)

    def test_cache_heavy_uses_cached_rate(self):
        model = next(m for m in self.graph["models"] if m["id"] == "gpt-6-astra")
        scenario = next(s for s in MODULE.SCENARIOS if s["id"] == "cache_heavy_agent_session")
        result = MODULE.estimate(model, scenario)
        self.assertEqual(result["total_prompt_tokens"], 40000)
        self.assertAlmostEqual(result["components_usd"]["cached_input"], 32000 * 0.075 / 1_000_000)

    def test_long_context_selects_higher_tier(self):
        record = next(r for r in self.output["estimates"] if r["model_id"] == "gpt-6-astra" and r["scenario_id"] == "long_context_review")
        self.assertEqual(record["estimate"]["selected_minimum_prompt_tier"], 272001)


if __name__ == "__main__":
    unittest.main()
