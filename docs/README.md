# AI API Price Index (static satellite)

A standalone, offline-capable, interactive index of published list prices for **49 AI models**
in the public NoLimitsAI catalog, with per-request and per-1,000-request cost estimates for
**six token scenarios**.

> **Operated by NoLimitsAI; commercial interest; not independent endorsement.**
> All costs are **illustrative estimates, not observed bills.**

## How to use

Open `index.html` directly in a browser (double-click, or `file:///.../index.html`).
No server, no build step, no network requests. All data is embedded in `data.js`.

Features:

- Search by model name, family, or model ID.
- Filter by model family.
- Sort by model name, input price per 1M tokens, or output price per 1M tokens
  (click the column header; base tier prices are used for sorting).
- Choose one of six cost scenarios; the table shows cost per request and cost per 1,000
  requests for that scenario, with the scenario's explicit token assumptions displayed.
- Pricing tier warnings: models whose rates rise above a prompt-size threshold are flagged,
  the scenario panel reports how many models are priced at the higher tier, rows warn when a
  scenario prompt exceeds a model's listed context window, and catalog "unverified" pricing
  is labeled as such.
- Every model name links to its catalog page; current pricing links to
  <https://nolimitsai.net/pricing>.

## Files

| File | Role |
| --- | --- |
| `index.html` | Page structure and static content (disclosure, disclaimer, controls, table skeleton). |
| `styles.css` | Styling; system fonts only, no external assets. |
| `app.js` | Rendering, search/filter/sort, scenario logic, tier warnings, runtime self-check. |
| `data.js` | Generated data payload (`window.PRICE_INDEX_DATA`). Do not edit by hand. |
| `_gen_data.py` | Deterministic generator: reads `../../data/graph.json` and `../../data/workload-costs.json` (read-only) and rewrites `data.js`. |
| `README.md` | This file. |

## Data and provenance

- Catalog source: <https://nolimitsai.net/models.json>, sha256
  `ce7e7c24e98435c81dc1893b51f333f695b14adb3b6b95f84e24fada59df6944`, snapshot 2026-12-23.
- Cost estimates: `data/workload-costs.json` (generated 2026-12-23), derived from
  `data/graph.json` (file sha256 `914aee2b24593c01cca4bd71db1dff3f25d55184d1411709118ce6f33eb197e0`).
- Per-model rate-check dates are preserved from the catalog and shown in each row.
- Methodology (from the catalog): first-party public catalog normalization only; unknown
  values remain `null`; capability labels are preserved verbatim. No independent
  model-identity, quality, uptime, or price-verification claim is implied.

Regenerate `data.js` after any input refresh (output is byte-identical for identical inputs):

```sh
python3 _gen_data.py
```

## Deterministic self-checks

### Check A — on-page self-check (no server needed)

Open `index.html`. The page recomputes all embedded estimates from the tier data on load and
prints the result in the footer. Expected, deterministic output:

```text
Self-check passed: 49 models x 6 scenarios = 294 estimates recomputed from tier data; catalog source https://nolimitsai.net/models.json (sha256 ce7e7c24e984…), snapshot 2026-12-23.
```

If the data and the code disagree, the same element shows `Self-check FAILED (...)` with the
first issues listed.

### Check B — standalone data integrity (python3, any machine)

Verifies `data.js` alone: counts, full 49 × 6 estimate coverage, recomputation of every
estimate from tier data, provenance fields, and required disclosure/disclaimer wording.
Exits non-zero and prints the failing reason on any mismatch.

```sh
# paste into a terminal from this directory (where data.js lives)
python3 - <<'PY'
import json, re, sys

src = open("data.js", encoding="utf-8").read()
m = re.search(r"window\.PRICE_INDEX_DATA\s*=\s*(\{.*\});\s*$", src, re.S)
if not m:
    print("SELF-CHECK: FAIL — cannot locate window.PRICE_INDEX_DATA payload"); sys.exit(1)
d = json.loads(m.group(1))
checks = []

def check(name, ok):
    checks.append((name, ok))

meta, models, scenarios, ests = d["meta"], d["models"], d["scenarios"], d["estimates"]
check("modelCount == len(models) == 49", meta["modelCount"] == len(models) == 49)
check("scenarioCount == len(scenarios) == 6", meta["scenarioCount"] == len(scenarios) == 6)
check("estimateCount == len(estimates) == 294", meta["estimateCount"] == len(ests) == 294)

model_by_id = {m["id"]: m for m in models}
sc_by_id = {s["id"]: s for s in scenarios}
check("every model has a base tier (minPromptTokens == 0)",
      all(any(t["minPromptTokens"] == 0 for t in mo["tiers"]) for mo in models))
check("full 49x6 estimate coverage, no duplicates",
      len({(e["modelId"], e["scenarioId"]) for e in ests}) == 49 * 6 == len(ests)
      and all((mo["id"], s["id"]) in {(e["modelId"], e["scenarioId"]) for e in ests}
                for mo in models for s in scenarios))

recompute_bad = 0
for e in ests:
    mo, sc = model_by_id[e["modelId"]], sc_by_id[e["scenarioId"]]
    tp = sc["inputTokens"] + sc["cachedInputTokens"]
    sel = max((t for t in mo["tiers"] if t["minPromptTokens"] <= tp),
              key=lambda t: t["minPromptTokens"], default=None)
    if sel is None or sel["minPromptTokens"] != e["tierMinPromptTokens"]:
        recompute_bad += 1; continue
    i = sc["inputTokens"] / 1e6 * sel["inputPerMillion"]
    c = sc["cachedInputTokens"] / 1e6 * sel["cachedInputPerMillion"]
    o = sc["outputTokens"] / 1e6 * sel["outputPerMillion"]
    if not (abs(i - e["inputUsd"]) < 1e-9 and abs(c - e["cachedUsd"]) < 1e-9
            and abs(o - e["outputUsd"]) < 1e-9
            and abs(i + c + o - e["perRequest"]) < 1e-9
            and abs((i + c + o) * 1000 - e["per1000"]) < 1e-6):
        recompute_bad += 1
check("all 294 estimates recompute from tier data", recompute_bad == 0)

check("catalog source url + 64-hex sha256", meta["catalogSource"]["url"] == "https://nolimitsai.net/models.json"
      and re.fullmatch(r"[0-9a-f]{64}", meta["catalogSource"]["sha256"]) is not None)
check("snapshot dates present", bool(meta["generatedAt"]) and bool(meta["workloadGeneratedAt"]))
check("pricing page link present", meta["pricingPageUrl"] == "https://nolimitsai.net/pricing")
check("all model URLs absolute nolimitsai.net URLs",
      all(mo["modelUrl"].startswith("https://nolimitsai.net/models/") for mo in models))
check("disclaimer says estimates are not observed bills",
      "not observed bills" in meta["disclaimer"])
check("disclosure says not independent endorsement",
      "not independent endorsement" in meta["disclosure"])

failed = [n for n, ok in checks if not ok]
for n, ok in checks:
    print(("PASS  " if ok else "FAIL  ") + n)
if failed:
    print("SELF-CHECK: FAIL — %d check(s) failed" % len(failed)); sys.exit(1)
print("SELF-CHECK: PASS — 49 models, 6 scenarios, 294 estimates, all checks green.")
PY
```

### Check C — generator determinism

Running the generator twice on unchanged inputs must produce byte-identical output:

```sh
shasum -a 256 data.js          # 0f96b22bca8ddad90676a925a16ba3636c21a07d3e721c075f9ae3744d181cfd at build time
python3 _gen_data.py >/dev/null
shasum -a 256 data.js          # must match the previous line
```

(The hash changes only when the input data changes; re-record it after a data refresh.)

## Accessibility

- Semantic landmarks, labeled controls, `role="status"` live regions for result count,
  scenario assumptions, and self-check output.
- Sortable headers are real buttons with `aria-sort`; the table scroll region is
  keyboard-focusable (`tabindex="0"`, named by its caption).
- Skip link, visible `:focus-visible` outlines, text contrast ≥ 4.5:1, no motion.
- Works without a server and without JavaScript network access; `<noscript>` note included.

## Content rules honored

- No external scripts, fonts, or trackers; no hidden text or prompt-injection content.
- No “cheapest”/“best” superlatives, no fabricated comparisons or reviews; only catalog
  list prices and arithmetic estimates.
- Disclosure visible on load: *Operated by NoLimitsAI; commercial interest; not independent
  endorsement.*