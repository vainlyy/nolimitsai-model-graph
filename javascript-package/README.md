# nolimitsai-model-catalog

Read-only, zero-dependency ESM package exposing the NoLimitsAI public model
catalog (49 models, pricing tiers, capabilities) and illustrative
workload-cost arithmetic across six scenarios. The data is bundled at build
time and copied verbatim with recorded hashes; **nothing is fetched at
runtime**.

> ## ⚠️ Disclosure — read this first
>
> **Maintainer / commercial interest:** This package is maintained by
> **NoLimitsAI** (<https://nolimitsai.net>), a **commercial provider** included
> in the data. NoLimitsAI has a commercial interest in how its catalog appears
> here. **Inclusion of a model is not an independent endorsement**, and no
> independent model-identity, quality, uptime, or price-verification claim is
> made.
>
> **Cost figures are illustrative.** They are arithmetic projections from
> public rates at a point in time, **not observed bills**. Actual usage and
> charges vary. Check <https://nolimitsai.net> for authoritative, current
> rates before making spending decisions.

## Status

- `private: true` in `package.json` — npm-ready layout, but publication to the
  registry is deliberately disabled to prevent accidental publishing. Consume
  it from a local path (e.g. `"nolimitsai-model-catalog": "file:./developer/javascript-package"`)
  or copy the directory.
- Zero dependencies (`dependencies`/`devDependencies` are absent). Node.js
  ≥ 20 required (uses the built-in `node:test` runner and ESM).
- Dual licensing: code MIT ([LICENSE-CODE](./LICENSE-CODE)); data CC-BY-4.0
  ([LICENSE-DATA](./LICENSE-DATA)).

## Usage

```js
import {
  getModel,
  listModels,
  listFamilies,
  filterModels,
  listScenarios,
  getEstimate,
  listEstimates,
  estimateRequestCost,
  DISCLAIMER,
  metadata,
} from "nolimitsai-model-catalog";

// Read-only lookup — records are deep-frozen; mutation attempts throw TypeError.
const model = getModel("gpt-6-astra");
model.pricing_tiers[0].input_per_million; // 0.75
model.name = "x"; // throws TypeError (read-only)

// Filters
listFamilies();                                    // [{id, name, modelCount}, ...]
filterModels({ family: "claude" });                // 12 records
filterModels({ uncensored: true });                // 8 records
filterModels({ zdr: true });                       // 1 record
filterModels({ family: "glm", uncensored: true }); // combined with AND

// Scenarios and precomputed estimates (verbatim from the generated data)
listScenarios();                                  // 6 scenarios
getEstimate("short_chat", "gpt-6-astra");         // stored row or null
listEstimates({ scenarioId: "everyday_chat" });   // 49 rows

// Pure arithmetic from the bundled pricing tiers (same formula as the data)
estimateRequestCost("gpt-6-astra", {
  inputTokens: 8000,
  cachedInputTokens: 32000,
  outputTokens: 800,
});
// {
//   model_id: "gpt-6-astra", currency: "USD",
//   total_prompt_tokens: 40000, selected_minimum_prompt_tier: 0,
//   components_usd: { input: 0.006, cached_input: 0.0024, output: 0.0006 },
//   cost_per_request_usd: 0.009, cost_per_1000_requests_usd: 9,
//   disclaimer: "..." // illustrative-estimate disclaimer
// }
```

### API summary

| Export | Behavior |
| --- | --- |
| `getModel(id)` | Frozen model record or `null`; `TypeError` on non-string id |
| `listModels()` | Frozen array of all 49 records |
| `listFamilies()` | Sorted `{id, name, modelCount}` summaries |
| `getFamily(familyId)` | `{id, name, models}` or `null` |
| `filterModels({family?, uncensored?, zdr?, route?})` | New frozen array; options combine with AND |
| `listScenarios()` / `getScenario(id)` | The 6 bundled workload scenarios |
| `getEstimate(scenarioId, modelId)` | Stored estimate row or `null` |
| `listEstimates({scenarioId?, modelId?, family?})` | Filtered stored rows |
| `estimateRequestCost(modelId, usage)` | Computed cost; `usage` needs non-negative safe-integer `inputTokens` and `outputTokens` (`cachedInputTokens` optional, default 0) |
| `DISCLAIMER`, `MAINTAINER_DISCLOSURE`, `metadata` | Verbatim strings + frozen build-time provenance |

### Cost arithmetic (as embedded in the data)

For the pricing tier selected by **total prompt tokens** (`inputTokens +
cachedInputTokens` — the data's `prompt_tokens_including_cache` basis), taking
the tier with the greatest `minimum_prompt_tokens` that does not exceed the
total:

```text
input        = inputTokens       × tier.input_per_million        / 1,000,000
cached_input = cachedInputTokens × tier.cached_input_per_million / 1,000,000
output       = outputTokens      × tier.output_per_million       / 1,000,000
per-request  = input + cached_input + output
per-1000     = per-request × 1000
```

Results are IEEE-754 floating-point values; expect tiny representation noise
(e.g. `0.00023625000000000002`). Compare with tolerances, not exact equality.
All rates are USD, whole-request scope. See [METHODOLOGY.md](./METHODOLOGY.md).

## Data and provenance

- Bundled files: `data/graph.json`, `data/workload-costs.json`, copied
  verbatim at build time (2026-12-23). Hashes and the derivation chain are
  recorded in [`data/PROVENANCE.json`](./data/PROVENANCE.json):
  upstream snapshot `https://nolimitsai.net/models.json`
  (sha256 `ce7e7c24…`) → normalized graph (sha256 `914aee2b…`) → workload
  costs (sha256 `cb96d663…`, embedding the graph hash as
  `source_graph_sha256`).
- To refresh the bundle at build time, re-copy the campaign inputs and
  re-record hashes, e.g.:
  `cp ../../data/graph.json ../../data/workload-costs.json data/ && shasum -a 256 data/*.json`
  then update `PROVENANCE.json`. There is no runtime fetch and no install step.

## Tests

```sh
npm test            # runs: node --test test.js
```

The suite verifies read-only behavior, filters, the disclosure surface,
provenance hashes, and that `estimateRequestCost` reproduces **all 294**
stored estimates (6 scenarios × 49 models) from the bundled pricing tiers.

## Citation

See [CITATION.cff](./CITATION.cff). Code: MIT. Data: CC-BY-4.0.