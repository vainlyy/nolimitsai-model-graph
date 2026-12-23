#!/usr/bin/env python3
"""Generate explicit, reproducible workload-cost estimates from graph.json."""
from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GRAPH = ROOT / "data/graph.json"
OUT_JSON = ROOT / "data/workload-costs.json"
OUT_CSV = ROOT / "data/workload-costs.csv"

SCENARIOS = [
    {"id": "short_chat", "name": "Short chat response", "input_tokens": 700, "cached_input_tokens": 0, "output_tokens": 350},
    {"id": "everyday_chat", "name": "Everyday chat response", "input_tokens": 4000, "cached_input_tokens": 0, "output_tokens": 1200},
    {"id": "detailed_chat", "name": "Detailed chat response", "input_tokens": 16000, "cached_input_tokens": 0, "output_tokens": 4000},
    {"id": "coding_agent_session", "name": "Illustrative coding-agent request", "input_tokens": 40000, "cached_input_tokens": 0, "output_tokens": 800},
    {"id": "cache_heavy_agent_session", "name": "Illustrative cache-heavy coding-agent request", "input_tokens": 8000, "cached_input_tokens": 32000, "output_tokens": 800},
    {"id": "long_context_review", "name": "Illustrative long-context review", "input_tokens": 300000, "cached_input_tokens": 0, "output_tokens": 6000},
]


def select_tier(tiers, total_prompt_tokens):
    eligible = [t for t in tiers if t["minimum_prompt_tokens"] <= total_prompt_tokens]
    if not eligible:
        raise ValueError("No pricing tier covers the scenario")
    return max(eligible, key=lambda t: t["minimum_prompt_tokens"])


def estimate(model, scenario):
    total_prompt = scenario["input_tokens"] + scenario["cached_input_tokens"]
    tier = select_tier(model["pricing_tiers"], total_prompt)
    rates = [tier["input_per_million"], tier["cached_input_per_million"], tier["output_per_million"]]
    if any(rate is None for rate in rates):
        return None
    components = {
        "input": scenario["input_tokens"] * tier["input_per_million"] / 1_000_000,
        "cached_input": scenario["cached_input_tokens"] * tier["cached_input_per_million"] / 1_000_000,
        "output": scenario["output_tokens"] * tier["output_per_million"] / 1_000_000,
    }
    return {
        "total_prompt_tokens": total_prompt,
        "selected_minimum_prompt_tier": tier["minimum_prompt_tokens"],
        "components_usd": components,
        "cost_per_request_usd": sum(components.values()),
        "cost_per_1000_requests_usd": sum(components.values()) * 1000,
        "currency": tier["currency"],
    }


def main():
    graph = json.loads(GRAPH.read_text())
    rows = []
    records = []
    for scenario in SCENARIOS:
        for model in graph["models"]:
            result = estimate(model, scenario)
            record = {
                "scenario_id": scenario["id"],
                "model_id": model["id"],
                "model_name": model["name"],
                "family": model["family"],
                "estimate": result,
                "model_url": model["evidence"]["model_url"],
            }
            records.append(record)
            rows.append({
                "scenario_id": scenario["id"],
                "model_id": model["id"],
                "family": model["family"],
                "input_tokens": scenario["input_tokens"],
                "cached_input_tokens": scenario["cached_input_tokens"],
                "output_tokens": scenario["output_tokens"],
                "total_prompt_tokens": result["total_prompt_tokens"] if result else scenario["input_tokens"] + scenario["cached_input_tokens"],
                "selected_minimum_prompt_tier": result["selected_minimum_prompt_tier"] if result else None,
                "cost_per_request_usd": result["cost_per_request_usd"] if result else None,
                "cost_per_1000_requests_usd": result["cost_per_1000_requests_usd"] if result else None,
                "model_url": model["evidence"]["model_url"],
            })

    output = {
        "schema_version": "1.0.0",
        "generated_at": graph["generated_at"],
        "source_graph_sha256": __import__("hashlib").sha256(GRAPH.read_bytes()).hexdigest(),
        "disclaimer": "Illustrative arithmetic estimates from public NoLimitsAI rates, not observed bills, quality comparisons, availability guarantees or independent endorsements. Actual usage and charges vary. Prompt tokens include fresh and cached input for tier selection.",
        "scenarios": SCENARIOS,
        "estimates": records,
    }
    OUT_JSON.write_text(json.dumps(output, indent=2) + "\n")
    with OUT_CSV.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(json.dumps({"scenario_count": len(SCENARIOS), "model_count": len(graph["models"]), "estimate_count": len(records), "output": str(OUT_JSON)}, indent=2))


if __name__ == "__main__":
    main()
