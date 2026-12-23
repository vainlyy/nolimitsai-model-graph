# nolimitsai-mcp

Stdlib-only Python package providing a read-only query CLI and a minimal
stdio JSON-RPC 2.0 server over the **NoLimitsAI public model catalog** and
its **precomputed scenario cost estimates**.

> **Commercial-interest disclosure:** This catalog is maintained by
> NoLimitsAI, a commercial provider included in its own data. Inclusion in
> this data is not independent endorsement. Cost figures are illustrative
> arithmetic estimates from public NoLimitsAI rates — not observed bills,
> quality comparisons, availability guarantees, or independent endorsements.
> Actual usage and charges vary.

## What this is (and is not)

- **Read-only.** No network access, no credentials, no writes. The data
  snapshots (`graph.json`, `workload-costs.json`) ship inside the package.
- **Stdlib-only.** No runtime dependencies. Python 3.9+.
- **MCP status: minimal subset, unverified against real MCP clients.** The
  `serve` subcommand implements a *MCP-compatible subset* over stdio:
  `initialize`, `notifications/initialized`, `ping`, `tools/list`, and
  `tools/call`. It is validated only by this project's own stdlib unit
  tests; it has **not** been exercised against an official MCP client SDK.
  Treat it as a plain JSON-RPC 2.0 stdio server that follows the MCP
  tool-protocol shape, not as a complete MCP server.

## Install (unpublished — local only)

This package is intentionally **unpublished** (no PyPI upload). To use it
locally:

```bash
pip install ./developer/python-mcp        # from the project root, if you choose to
```

Or run directly without installing:

```bash
PYTHONPATH=src python3 -m nolimitsai_mcp --help
```

## CLI

```bash
# List models (optional filters: --query, --family, --uncensored, --route, --limit)
nolimitsai-mcp list-models --family gpt --limit 5

# Exact full record for one model (pricing tiers, context, capabilities, evidence)
nolimitsai-mcp get-model gpt-6-astra

# Illustrative workload scenarios with their token assumptions
nolimitsai-mcp list-scenarios

# Precomputed per-model cost estimates for a scenario (optionally one model)
nolimitsai-mcp scenario-costs --scenario short_chat
nolimitsai-mcp scenario-costs --scenario long_context_review --model gpt-6-astra

# Run the stdio JSON-RPC 2.0 server (MCP-compatible subset)
nolimitsai-mcp serve
```

All query output is JSON on stdout; errors go to stderr with exit code 1.

Set `NOLIMITS_MCP_DATA_DIR` to a directory containing `graph.json` and
`workload-costs.json` to query a newer snapshot instead of the bundled one
(read-only; files are never modified).

## JSON-RPC stdio server

`nolimitsai-mcp serve` reads newline-delimited JSON-RPC 2.0 requests from
stdin and writes responses to stdout. Example:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | nolimitsai-mcp serve
```

Tools exposed via `tools/list` / `tools/call`:

| Tool | Arguments | Purpose |
| --- | --- | --- |
| `list_models` | `query?`, `family?`, `uncensored?`, `route?`, `limit?` | List model summaries with optional filters |
| `get_model` | `model_id` (required) | Exact full catalog record for one model |
| `list_scenarios` | — | Scenarios with input/cached/output token assumptions |
| `scenario_costs` | `scenario_id` (required), `model_id?` | Precomputed cost estimates with token assumptions |

The `initialize` response states this implementation's MCP subset status and
commercial-interest disclosure inline.

## Data

- `src/nolimitsai_mcp/data/graph.json` — normalized model catalog snapshot
  (schema 1.0.0, 49 models), copied from the project `data/` directory.
- `src/nolimitsai_mcp/data/workload-costs.json` — precomputed scenario cost
  estimates (6 scenarios × 49 models), copied from the project `data/`
  directory.

Data is licensed **CC-BY-4.0** (see `DATA-LICENSE.md`); code is licensed
**MIT** (see `LICENSE`). See `METHODOLOGY.md` for provenance and limitations.

## Tests

Stdlib `unittest` only:

```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

## Citation

See `CITATION.cff`.