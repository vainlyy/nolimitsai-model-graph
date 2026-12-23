# Methodology

How the bundled data was produced, what it claims, and how the package's cost
arithmetic relates to it.

> **Disclosure.** Maintained by **NoLimitsAI** (<https://nolimitsai.net>), a
> **commercial provider** included in this data; inclusion is **not independent
> endorsement**. All figures are first-party catalog normalization and
> illustrative arithmetic, not independent verification or observed bills.

## Provenance chain

1. **Upstream snapshot** — `https://nolimitsai.net/models.json`, captured
   2026-12-23, sha256 `ce7e7c24e98435c81dc1893b51f333f695b14adb3b6b95f84e24fada59df6944`
   (recorded inside `data/graph.json` as `source.sha256`; hashes detect drift,
   they do not assert independent verification).
2. **Normalized graph** — `data/graph.json`, generated 2026-12-23 from the
   snapshot by first-party catalog normalization. sha256
   `914aee2b24593c01cca4bd71db1dff3f25d55184d1411709118ce6f33eb197e0`.
3. **Workload costs** — `data/workload-costs.json`, generated 2026-12-23 by
   applying scenario token profiles to the graph's pricing tiers. sha256
   `cb96d663ff058f4bb061c748c2e39c53816e4c881039a9cdfd2f40564a0b33e6`; it
   embeds `source_graph_sha256`, equal to step 2's hash, so the derivation is
   verifiable offline.

Both files were copied **verbatim at build time** into this package
(`data/`, 2026-12-23). Byte sizes and hashes are recorded in
[`data/PROVENANCE.json`](./data/PROVENANCE.json). The package performs **no
runtime fetching**; it reads the local copies. To refresh, re-copy from the
campaign `data/` directory and re-record hashes.

## Graph normalization rules (`data/graph.json`)

Verbatim from the data's own methodology field:

> First-party public catalog normalization only. No independent
> model-identity, quality, uptime or price-verification claim is implied.
> Unknown values are null. Capability labels are preserved verbatim.

Concretely:

- One record per catalog model (49 total), keyed by catalog `id`.
- `pricing_tiers`: list of `{minimum_prompt_tokens, input_per_million,
  cached_input_per_million, output_per_million, currency, basis, scope}`.
  All tiers in the current data use `basis: "prompt_tokens_including_cache"`
  and `scope: "whole_request"`, currency USD.
- `context_tokens` may be `null` when the catalog reports no value (never
  invented).
- `zdr` / `uncensored` are boolean catalog flags; `capabilities.tools|vision|
  streaming` keep verbatim labels (`supported` / `unsupported` / `unverified`).
- `evidence` records per-model source URLs and the date pricing was checked.

## Scenario definitions (`data/workload-costs.json`)

Six illustrative token profiles (fresh input / cached input / output):

| Scenario id | Name | Input | Cached | Output |
| --- | --- | ---: | ---: | ---: |
| `short_chat` | Short chat response | 700 | 0 | 350 |
| `everyday_chat` | Everyday chat response | 4000 | 0 | 1200 |
| `detailed_chat` | Detailed chat response | 16000 | 0 | 4000 |
| `coding_agent_session` | Illustrative coding-agent request | 40000 | 0 | 800 |
| `cache_heavy_agent_session` | Illustrative cache-heavy coding-agent request | 8000 | 32000 | 800 |
| `long_context_review` | Illustrative long-context review | 300000 | 0 | 6000 |

These are examples for comparison, not measurements of real usage patterns.

## Cost arithmetic

For each (scenario, model) pair, the generator and this package's
`estimateRequestCost` apply the same rules:

1. **Tier selection** uses total prompt tokens = fresh input + cached input
   (the `prompt_tokens_including_cache` basis). The selected tier is the one
   with the greatest `minimum_prompt_tokens` not exceeding the total; the
   result reports it as `selected_minimum_prompt_tier`.
2. **Components** (USD):
   - `input = inputTokens × tier.input_per_million / 1e6`
   - `cached_input = cachedInputTokens × tier.cached_input_per_million / 1e6`
   - `output = outputTokens × tier.output_per_million / 1e6`
3. **Totals**: `cost_per_request_usd` is the sum of components;
   `cost_per_1000_requests_usd` multiplies it by 1000.

Values are IEEE-754 doubles; the stored file contains representation noise
(e.g. `0.00023625000000000002`) and comparisons should use tolerances. The
test suite recomputes all 294 stored estimates (6 scenarios × 49 models) and
asserts agreement within a 1e-9 relative tolerance.

## Limits and disclaimer

Verbatim from the data's own disclaimer field:

> Illustrative arithmetic estimates from public NoLimitsAI rates, not observed
> bills, quality comparisons, availability guarantees or independent
> endorsements. Actual usage and charges vary. Prompt tokens include fresh and
> cached input for tier selection.

Additional cautions:

- Prices change; each model's `evidence.pricing_checked_at` shows when its
  rates were last observed. Do not treat bundled rates as current without
  checking <https://nolimitsai.net>.
- Absence of a model here is not a statement about any other model; the
  catalog reflects NoLimitsAI's first-party listing only.
- No uptime, quality, latency, or identity claims are made or implied.

## Licensing

- Code (this package): MIT — see `LICENSE-CODE`.
- Data (`data/*.json`): CC BY 4.0 — see `LICENSE-DATA` and `CITATION.cff`.