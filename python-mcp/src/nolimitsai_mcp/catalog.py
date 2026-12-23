"""Read-only catalog queries over bundled NoLimitsAI graph and workload-cost data.

No network access, no credentials, no third-party dependencies. The data
snapshots are bundled inside the package under ``nolimitsai_mcp/data`` and
are treated as immutable inputs. Set the environment variable
``NOLIMITS_MCP_DATA_DIR`` to point at a directory containing ``graph.json``
and ``workload-costs.json`` to override the bundled copies (read-only).
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

COMMERCIAL_DISCLOSURE = (
    "Maintained by NoLimitsAI, a commercial provider included in this data. "
    "Inclusion is not independent endorsement. Estimates are illustrative "
    "arithmetic from public NoLimitsAI rates, not observed bills or guarantees."
)

CATALOG_PROVENANCE = {
    "commercial_interest": True,
    "disclosure": COMMERCIAL_DISCLOSURE,
    "network_access": False,
    "credentials": "none",
    "data_licenses": {
        "code": "MIT",
        "data": "CC-BY-4.0",
    },
}

# Tool schemas shared by the CLI and the stdio JSON-RPC server.
TOOL_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "name": "list_models",
        "description": (
            "List catalog models as summaries. Optional filters: substring "
            "query over id/name/family, exact family id, uncensored flag, "
            "route. Read-only. Commercial-interest data (NoLimitsAI)."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Case-insensitive substring filter."},
                "family": {"type": "string", "description": "Exact family id, e.g. 'gpt'."},
                "uncensored": {"type": "boolean", "description": "Filter by uncensored flag."},
                "route": {"type": "string", "description": "Route the model supports, e.g. 'api'."},
                "limit": {"type": "integer", "description": "Maximum number of results.", "minimum": 1},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "get_model",
        "description": (
            "Get the exact full catalog record for one model id, or null if "
            "unknown. Includes pricing tiers, context window, capabilities "
            "(verified vs unverified preserved), routes and evidence."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {"model_id": {"type": "string"}},
            "required": ["model_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "list_scenarios",
        "description": (
            "List illustrative workload scenarios with their token "
            "assumptions (input, cached input, output tokens)."
        ),
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "scenario_costs",
        "description": (
            "Return precomputed per-model cost estimates for one scenario, "
            "including the scenario's token assumptions and the selected "
            "pricing tier. Omit model_id for all models."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "scenario_id": {"type": "string"},
                "model_id": {"type": "string", "description": "Optional; restrict to one model."},
            },
            "required": ["scenario_id"],
            "additionalProperties": False,
        },
    },
]

_MODEL_SUMMARY_FIELDS = (
    "id",
    "name",
    "family",
    "family_name",
    "context_tokens",
    "uncensored",
    "zdr",
    "routes",
    "capabilities",
)


class CatalogError(ValueError):
    """Raised when a requested model or scenario does not exist."""


class Catalog:
    """Immutable, read-only view over the bundled data snapshots."""

    def __init__(self, graph: Dict[str, Any], workloads: Dict[str, Any]):
        self._graph = graph
        self._workloads = workloads
        self._models_by_id: Dict[str, Dict[str, Any]] = {
            m["id"]: m for m in graph.get("models", [])
        }
        self._scenarios_by_id: Dict[str, Dict[str, Any]] = {
            s["id"]: s for s in workloads.get("scenarios", [])
        }
        self._estimates_by_scenario: Dict[str, List[Dict[str, Any]]] = {}
        for record in workloads.get("estimates", []):
            self._estimates_by_scenario.setdefault(
                record.get("scenario_id", ""), []
            ).append(record)

    # -- construction -----------------------------------------------------

    @classmethod
    def bundled(cls) -> "Catalog":
        return cls.from_dir(cls.bundled_data_dir())

    @staticmethod
    def bundled_data_dir() -> Path:
        return Path(__file__).resolve().parent / "data"

    @classmethod
    def from_dir(cls, directory: Path) -> "Catalog":
        graph = json.loads((Path(directory) / "graph.json").read_text(encoding="utf-8"))
        workloads = json.loads(
            (Path(directory) / "workload-costs.json").read_text(encoding="utf-8")
        )
        return cls(graph, workloads)

    @classmethod
    def from_environment(cls) -> "Catalog":
        """Load from $NOLIMITS_MCP_DATA_DIR if set, else the bundled snapshot."""
        override = os.environ.get("NOLIMITS_MCP_DATA_DIR")
        if override:
            return cls.from_dir(Path(override))
        return cls.bundled()

    @classmethod
    def default(cls) -> "Catalog":
        return cls.from_environment()

    # -- metadata ----------------------------------------------------------

    @property
    def maintainer(self) -> Dict[str, Any]:
        return self._graph.get("maintainer", {})

    @property
    def graph_metadata(self) -> Dict[str, Any]:
        return {
            "schema_version": self._graph.get("schema_version"),
            "generated_at": self._graph.get("generated_at"),
            "model_count": self._graph.get("model_count"),
            "source": self._graph.get("source"),
            "methodology": self._graph.get("methodology"),
        }

    @property
    def workloads_metadata(self) -> Dict[str, Any]:
        return {
            "schema_version": self._workloads.get("schema_version"),
            "generated_at": self._workloads.get("generated_at"),
            "source_graph_sha256": self._workloads.get("source_graph_sha256"),
            "disclaimer": self._workloads.get("disclaimer"),
        }

    # -- queries -----------------------------------------------------------

    def list_models(
        self,
        query: Optional[str] = None,
        family: Optional[str] = None,
        uncensored: Optional[bool] = None,
        route: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        results = []
        for model in self._graph.get("models", []):
            if query is not None:
                needle = query.lower()
                haystack = " ".join(
                    str(model.get(field) or "")
                    for field in ("id", "name", "family", "family_name")
                ).lower()
                if needle not in haystack:
                    continue
            if family is not None and model.get("family") != family:
                continue
            if uncensored is not None and bool(model.get("uncensored")) is not bool(uncensored):
                continue
            if route is not None and route not in (model.get("routes") or []):
                continue
            results.append({field: model.get(field) for field in _MODEL_SUMMARY_FIELDS})
        if limit is not None:
            results = results[:limit]
        return results

    def get_model(self, model_id: str) -> Optional[Dict[str, Any]]:
        return self._models_by_id.get(model_id)

    def require_model(self, model_id: str) -> Dict[str, Any]:
        model = self.get_model(model_id)
        if model is None:
            raise CatalogError(f"unknown model_id: {model_id}")
        return model

    def list_scenarios(self) -> List[Dict[str, Any]]:
        return list(self._workloads.get("scenarios", []))

    def get_scenario(self, scenario_id: str) -> Dict[str, Any]:
        scenario = self._scenarios_by_id.get(scenario_id)
        if scenario is None:
            raise CatalogError(f"unknown scenario_id: {scenario_id}")
        return scenario

    def scenario_costs(
        self, scenario_id: str, model_id: Optional[str] = None
    ) -> Dict[str, Any]:
        scenario = self.get_scenario(scenario_id)
        if model_id is not None:
            self.require_model(model_id)
        records = [
            record
            for record in self._estimates_by_scenario.get(scenario_id, [])
            if model_id is None or record.get("model_id") == model_id
        ]
        return {
            "scenario": scenario,
            "token_assumptions": {
                "input_tokens": scenario.get("input_tokens"),
                "cached_input_tokens": scenario.get("cached_input_tokens"),
                "output_tokens": scenario.get("output_tokens"),
            },
            "estimates": records,
            "estimate_count": len(records),
            "disclaimer": self._workloads.get("disclaimer"),
            "commercial_interest_disclosure": COMMERCIAL_DISCLOSURE,
        }

    # -- dispatch used by CLI and server -----------------------------------

    def call_tool(self, name: str, arguments: Optional[Dict[str, Any]] = None) -> Any:
        args = arguments or {}
        if not isinstance(args, dict):
            raise CatalogError("arguments must be an object")
        if name == "list_models":
            return self.list_models(
                query=args.get("query"),
                family=args.get("family"),
                uncensored=args.get("uncensored"),
                route=args.get("route"),
                limit=args.get("limit"),
            )
        if name == "get_model":
            model_id = args.get("model_id")
            if not isinstance(model_id, str) or not model_id:
                raise CatalogError("get_model requires a string 'model_id'")
            model = self.get_model(model_id)
            if model is None:
                raise CatalogError(f"unknown model_id: {model_id}")
            return model
        if name == "list_scenarios":
            return self.list_scenarios()
        if name == "scenario_costs":
            scenario_id = args.get("scenario_id")
            if not isinstance(scenario_id, str) or not scenario_id:
                raise CatalogError("scenario_costs requires a string 'scenario_id'")
            model_id = args.get("model_id")
            if model_id is not None and (not isinstance(model_id, str) or not model_id):
                raise CatalogError("scenario_costs 'model_id' must be a non-empty string")
            return self.scenario_costs(scenario_id, model_id)
        raise CatalogError(f"unknown tool: {name}")