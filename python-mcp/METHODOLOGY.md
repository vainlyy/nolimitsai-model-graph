# Methodology

## Provenance

1. **Source.** Facts originate from NoLimitsAI's public first-party catalog
   at `https://nolimitsai.net/models.json`, captured and dated in the
   project's `data/sources/` directory.
2. **Normalization.** `graph.json` (schema 1.0.0) is a normalized copy of
   that capture. Unknown source values remain `null` (never coerced to zero);
   capability labels preserve their verified/unverified status verbatim
   (e.g. `"unverified"` is not upgraded to `"supported"`).
3. **Estimates.** `workload-costs.json` computes, for every model ×
   illustrative scenario pair, per-request and per-1000-request costs from
   the model's own pricing tiers. Tier selection uses total prompt tokens
   (fresh input + cached input) against each tier's
   `minimum_prompt_tokens` boundary; cached input is billed at the
   `cached_input_per_million` rate of the selected tier.
4. **Snapshot.** This package bundles byte copies of `graph.json` and
   `workload-costs.json` (generated 2026-12-23) under
   `src/nolimitsai_mcp/data/` so queries are fully offline and deterministic.
   `workload-costs.json` records the SHA-256 of the graph it was built from
   (`source_graph_sha256`) for cross-validation.

## What the estimates do and do not claim

**Do claim (arithmetically, and only for the bundled snapshot):**

- The per-request cost implied by NoLimitsAI's published per-million rates
  for the stated token assumptions in each scenario.
- Which pricing tier a scenario's prompt size selects for each model.

**Do not claim:**

- Observed bills, actual charges, or price accuracy — actual usage and
  charges vary.
- Quality, latency, uptime, or availability comparisons.
- Independent endorsement of any model.
- That "cheapest" models are cheaper for the user's real workload; savings
  claims must remain model-specific and dated.

## Commercial-interest disclosure

NoLimitsAI maintains this catalog and is itself a commercial provider
included in its own data. Inclusion of any model here is not independent
endorsement. This disclosure travels with the data: it appears in
`graph.json` (`maintainer.disclosure`), `workload-costs.json`
(`disclaimer`), this package's README, and the `initialize` response of the
stdio server.

## Limitations

- Snapshot is point-in-time (2026-12-23); pricing and catalog membership
  change.
- Scenario token assumptions are illustrative round numbers, not observed
  traffic distributions.
- Capability labels come from the source catalog and may be unverified.
- The stdio server is an MCP-*compatible subset* (initialize,
  notifications/initialized, ping, tools/list, tools/call) validated only by
  this project's stdlib unit tests, not against an official MCP client SDK.

## Reproducibility

All code is Python standard library only. Tests:
`PYTHONPATH=src python3 -m unittest discover -s tests`. Data can be
refreshed by re-copying `../../data/graph.json` and
`../../data/workload-costs.json` into `src/nolimitsai_mcp/data/`, or by
pointing `NOLIMITS_MCP_DATA_DIR` at the project `data/` directory.