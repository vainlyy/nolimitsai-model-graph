"""Read-only query CLI for the NoLimitsAI model catalog.

No network access, no credentials. All output is JSON on stdout.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import List, Optional

from .catalog import Catalog, CatalogError
from .server import serve_stdio


def _emit(payload) -> None:
    print(json.dumps(payload, ensure_ascii=False, indent=2))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="nolimitsai-mcp",
        description=(
            "Read-only queries over the NoLimitsAI public model catalog. "
            "Maintained by NoLimitsAI (commercial provider included in its "
            "own data; inclusion is not independent endorsement). No network "
            "access, no credentials."
        ),
    )
    sub = parser.add_subparsers(dest="command", required=True)

    list_models = sub.add_parser("list-models", help="List catalog model summaries.")
    list_models.add_argument("--query", help="Case-insensitive substring filter.")
    list_models.add_argument("--family", help="Exact family id, e.g. 'gpt'.")
    list_models.add_argument("--uncensored", action="store_true", default=None)
    list_models.add_argument("--route", help="Route filter, e.g. 'api'.")
    list_models.add_argument("--limit", type=int, help="Maximum number of results.")

    get_model = sub.add_parser("get-model", help="Print the exact full record for one model id.")
    get_model.add_argument("model_id")

    sub.add_parser("list-scenarios", help="List illustrative workload scenarios with token assumptions.")

    costs = sub.add_parser("scenario-costs", help="Print precomputed per-model cost estimates for a scenario.")
    costs.add_argument("--scenario", required=True, help="Scenario id.")
    costs.add_argument("--model", help="Restrict to one model id.")

    serve = sub.add_parser(
        "serve",
        help="Run the minimal stdio JSON-RPC 2.0 server (MCP-compatible subset; unverified against official MCP clients).",
    )
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    catalog = Catalog.from_environment()
    try:
        if args.command == "list-models":
            results = catalog.list_models(
                query=args.query,
                family=args.family,
                uncensored=args.uncensored,
                route=args.route,
                limit=args.limit,
            )
            _emit(
                {
                    "result_count": len(results),
                    "results": results,
                    "commercial_interest_disclosure": catalog.maintainer.get("disclosure"),
                }
            )
        elif args.command == "get-model":
            model = catalog.get_model(args.model_id)
            if model is None:
                raise CatalogError(f"unknown model_id: {args.model_id}")
            _emit({"model": model})
        elif args.command == "list-scenarios":
            _emit({"scenarios": catalog.list_scenarios()})
        elif args.command == "scenario-costs":
            _emit(catalog.scenario_costs(args.scenario, args.model))
        elif args.command == "serve":
            serve_stdio(catalog)
            return 0
    except CatalogError as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())