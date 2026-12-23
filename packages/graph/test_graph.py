#!/usr/bin/env python3
import csv
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class GraphTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.graph = json.loads((ROOT / "data/graph.json").read_text())
        cls.source = json.loads((ROOT / "data/sources/models.json").read_text())
        with (ROOT / "data/graph.csv").open() as handle:
            cls.rows = list(csv.DictReader(handle))

    def test_model_count_and_unique_ids(self):
        ids = [m["id"] for m in self.graph["models"]]
        self.assertEqual(len(ids), len(self.source["models"]))
        self.assertEqual(self.graph["source"]["source_model_count"], len(ids))
        self.assertEqual(len(ids), len(set(ids)))

    def test_every_source_model_is_present(self):
        self.assertEqual(
            {m["id"] for m in self.graph["models"]},
            {m["id"] for m in self.source["models"]},
        )

    def test_tiers_and_csv_match(self):
        tier_count = sum(len(m["pricing_tiers"]) for m in self.graph["models"])
        self.assertEqual(tier_count, len(self.rows))
        self.assertGreaterEqual(tier_count, len(self.graph["models"]))

    def test_nulls_are_not_coerced(self):
        for model in self.graph["models"]:
            for tier in model["pricing_tiers"]:
                for field in ("input_per_million", "cached_input_per_million", "output_per_million"):
                    self.assertIsNot(tier[field], 0, f"Unexpected zero coercion: {model['id']} {field}")

    def test_capability_labels_preserved(self):
        source_caps = {m["id"]: m["capabilities"] for m in self.source["models"]}
        for model in self.graph["models"]:
            self.assertEqual(model["capabilities"], source_caps[model["id"]])

    def test_commercial_disclosure(self):
        self.assertTrue(self.graph["maintainer"]["commercial_interest"])
        self.assertIn("not independent endorsement", self.graph["maintainer"]["disclosure"])


if __name__ == "__main__":
    unittest.main()
