import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from nolimitsai_mcp.catalog import CATALOG_PROVENANCE, Catalog, CatalogError, TOOL_DEFINITIONS  # noqa: E402


class CatalogTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = Catalog.bundled()
        cls.graph = Catalog.bundled().graph_metadata
        cls.workloads = cls.catalog.workloads_metadata

    def test_bundled_data_present_and_consistent(self):
        self.assertEqual(self.graph["model_count"], 49)
        self.assertEqual(len(self.catalog.list_models()), 49)
        self.assertEqual(len(self.catalog.list_scenarios()), 6)

    def test_commercial_disclosure(self):
        self.assertTrue(CATALOG_PROVENANCE["commercial_interest"])
        self.assertIn("NoLimitsAI", CATALOG_PROVENANCE["disclosure"])
        self.assertFalse(CATALOG_PROVENANCE["network_access"])

    def test_list_models_filters(self):
        gpt = self.catalog.list_models(family="gpt")
        self.assertTrue(gpt)
        self.assertTrue(all(m["family"] == "gpt" for m in gpt))
        query = self.catalog.list_models(query="astra")
        self.assertTrue(query)
        self.assertTrue(all("astra" in (m["name"] + m["id"]).lower() for m in query))
        limited = self.catalog.list_models(limit=3)
        self.assertEqual(len(limited), 3)

    def test_get_model_exact(self):
        model = self.catalog.get_model("gpt-6-astra")
        self.assertIsNotNone(model)
        self.assertEqual(model["id"], "gpt-6-astra")
        self.assertIn("pricing_tiers", model)
        self.assertIsNone(self.catalog.get_model("does-not-exist"))

    def test_scenarios_have_token_assumptions(self):
        for scenario in self.catalog.list_scenarios():
            for key in ("id", "name", "input_tokens", "cached_input_tokens", "output_tokens"):
                self.assertIn(key, scenario)
            self.assertGreaterEqual(scenario["input_tokens"], 0)

    def test_scenario_costs_cross_check_with_source(self):
        result = self.catalog.scenario_costs("short_chat", "gpt-6-astra")
        self.assertEqual(result["estimate_count"], 1)
        self.assertEqual(result["token_assumptions"]["input_tokens"], 700)
        self.assertEqual(result["token_assumptions"]["output_tokens"], 350)
        estimate = result["estimates"][0]["estimate"]
        self.assertAlmostEqual(
            estimate["cost_per_request_usd"],
            (700 * 0.75 + 350 * 0.75) / 1_000_000,
        )

    def test_scenario_costs_all_models(self):
        result = self.catalog.scenario_costs("everyday_chat")
        self.assertEqual(result["estimate_count"], 49)
        self.assertIn("NoLimitsAI", result["commercial_interest_disclosure"])

    def test_tier_boundary_via_scenario_costs(self):
        # long_context_review prompt tokens (300000) cross gpt-6-astra's 272001 tier boundary.
        result = self.catalog.scenario_costs("long_context_review", "gpt-6-astra")
        estimate = result["estimates"][0]["estimate"]
        self.assertEqual(estimate["selected_minimum_prompt_tier"], 272001)

    def test_unknown_ids_raise(self):
        with self.assertRaises(CatalogError):
            self.catalog.scenario_costs("no_such_scenario")
        with self.assertRaises(CatalogError):
            self.catalog.scenario_costs("short_chat", "no_such_model")

    def test_call_tool_dispatch(self):
        models = self.catalog.call_tool("list_models", {"query": "deepseek"})
        self.assertTrue(models)
        with self.assertRaises(CatalogError):
            self.catalog.call_tool("bogus_tool")
        with self.assertRaises(CatalogError):
            self.catalog.call_tool("get_model")

    def test_tool_definitions_well_formed(self):
        names = {tool["name"] for tool in TOOL_DEFINITIONS}
        self.assertEqual(names, {"list_models", "get_model", "list_scenarios", "scenario_costs"})
        for tool in TOOL_DEFINITIONS:
            self.assertIn("inputSchema", tool)
            self.assertEqual(tool["inputSchema"]["type"], "object")


if __name__ == "__main__":
    unittest.main()