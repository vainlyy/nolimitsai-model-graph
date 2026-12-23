#!/usr/bin/env python3
"""Build the public NoLimitsAI model graph from captured first-party JSON.

No network access and no third-party dependencies. Unknown source values remain null.
"""
from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "data/sources/models.json"
MANIFEST = ROOT / "data/source-manifest.json"
OUT_JSON = ROOT / "data/graph.json"
OUT_CSV = ROOT / "data/graph.csv"
OUT_SUMMARY = ROOT / "data/graph-summary.json"
BASE = "https://nolimitsai.net"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def nullable(value):
    """Preserve explicit nulls and absent values; never coerce them to zero."""
    return None if value is None else value


def main() -> None:
    source_bytes = SOURCE.read_bytes()
    source = json.loads(source_bytes)
    manifest = json.loads(MANIFEST.read_text())
    models = []
    flat_rows = []

    for raw in source.get("models", []):
        pricing = raw.get("pricing") or {}
        context = raw.get("contextPricing") or {}
        tiers = context.get("tiers") or [
            {
                "minimumPromptTokens": 0,
                "input": pricing.get("input"),
                "cachedInput": pricing.get("cachedInput"),
                "output": pricing.get("output"),
            }
        ]
        normalized_tiers = []
        for tier in tiers:
            normalized = {
                "minimum_prompt_tokens": tier.get("minimumPromptTokens", 0),
                "input_per_million": nullable(tier.get("input")),
                "cached_input_per_million": nullable(tier.get("cachedInput")),
                "output_per_million": nullable(tier.get("output")),
                "currency": pricing.get("currency"),
                "basis": context.get("basis"),
                "scope": context.get("scope"),
            }
            normalized_tiers.append(normalized)

        model = {
            "id": raw["id"],
            "name": raw.get("name"),
            "family": (raw.get("family") or {}).get("id"),
            "family_name": (raw.get("family") or {}).get("name"),
            "pricing_tiers": normalized_tiers,
            "context_tokens": nullable(raw.get("contextTokens")),
            "zdr": raw.get("zdr"),
            "uncensored": raw.get("uncensored"),
            "routes": raw.get("routes") or [],
            "capabilities": {
                "tools": (raw.get("capabilities") or {}).get("tools"),
                "vision": (raw.get("capabilities") or {}).get("vision"),
                "streaming": (raw.get("capabilities") or {}).get("streaming"),
            },
            "evidence": {
                "source_url": f"{BASE}/models.json",
                "model_url": f"{BASE}/models/{raw['id']}",
                "pricing_checked_at": context.get("checkedAt"),
                "pricing_evidence": context.get("evidence"),
            },
        }
        models.append(model)

        for tier in normalized_tiers:
            flat_rows.append(
                {
                    "model_id": model["id"],
                    "model_name": model["name"],
                    "family": model["family"],
                    "minimum_prompt_tokens": tier["minimum_prompt_tokens"],
                    "input_per_million": tier["input_per_million"],
                    "cached_input_per_million": tier["cached_input_per_million"],
                    "output_per_million": tier["output_per_million"],
                    "currency": tier["currency"],
                    "context_tokens": model["context_tokens"],
                    "uncensored": model["uncensored"],
                    "zdr": model["zdr"],
                    "routes": "|".join(model["routes"]),
                    "tools": model["capabilities"]["tools"],
                    "vision": model["capabilities"]["vision"],
                    "streaming": model["capabilities"]["streaming"],
                    "pricing_checked_at": model["evidence"]["pricing_checked_at"],
                    "source_url": model["evidence"]["source_url"],
                    "model_url": model["evidence"]["model_url"],
                }
            )

    graph = {
        "schema_version": "1.0.0",
        "generated_at": "2026-12-23",
        "maintainer": {
            "name": "NoLimitsAI",
            "url": BASE,
            "commercial_interest": True,
            "disclosure": "Maintained from NoLimitsAI's public catalog. NoLimitsAI is a commercial provider included in this data; inclusion is not independent endorsement.",
        },
        "methodology": "First-party public catalog normalization only. No independent model-identity, quality, uptime or price-verification claim is implied. Unknown values are null. Capability labels are preserved verbatim.",
        "source": {
            "url": f"{BASE}/models.json",
            "sha256": hashlib.sha256(source_bytes).hexdigest(),
            "manifest_sha256": sha256(MANIFEST),
            "source_model_count": source.get("count"),
        },
        "model_count": len(models),
        "models": models,
    }
    OUT_JSON.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n")

    with OUT_CSV.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(flat_rows[0]))
        writer.writeheader()
        writer.writerows(flat_rows)

    summary = {
        "schema_version": 1,
        "generated_at": graph["generated_at"],
        "source_sha256": graph["source"]["sha256"],
        "model_count": len(models),
        "pricing_tier_count": len(flat_rows),
        "families": dict(sorted(Counter(m["family"] for m in models).items())),
        "uncensored_model_count": sum(m["uncensored"] is True for m in models),
        "zdr_model_count": sum(m["zdr"] is True for m in models),
        "tool_status": dict(sorted(Counter(m["capabilities"]["tools"] for m in models).items())),
        "missing_pricing_check_count": sum(not m["evidence"]["pricing_checked_at"] for m in models),
    }
    OUT_SUMMARY.write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
