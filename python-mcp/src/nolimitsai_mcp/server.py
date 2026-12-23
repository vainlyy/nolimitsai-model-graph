"""Minimal JSON-RPC 2.0 server over stdio, MCP-compatible subset.

MCP implementation status (clearly marked): this server implements the
read-only tool subset of the Model Context Protocol over stdio:
``initialize``, ``notifications/initialized``, ``tools/list`` and
``tools/call``. It is validated only by this project's own stdlib unit tests;
it has NOT been exercised against an official MCP client SDK. Treat it as
"MCP-compatible subset, unverified against real MCP clients" rather than a
complete MCP server.

No network access, no credentials, no third-party dependencies.
"""

from __future__ import annotations

import json
import sys
from typing import Any, Dict, Optional, TextIO

from . import __version__
from .catalog import CATALOG_PROVENANCE, COMMERCIAL_DISCLOSURE, Catalog, CatalogError, TOOL_DEFINITIONS

PROTOCOL_VERSION = "2025-03-26"
SUPPORTED_PROTOCOL_VERSIONS = ("2024-11-05", "2025-03-26", "2025-06-18")
SERVER_NAME = "nolimitsai-mcp"

PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603
TOOL_EXECUTION_ERROR = -32000


def _result(request_id: Any, result: Dict[str, Any]) -> Dict[str, Any]:
    return {"jsonrpc": "2.0", "id": request_id, "result": result}


def _error(request_id: Any, code: int, message: str, data: Any = None) -> Dict[str, Any]:
    error: Dict[str, Any] = {"code": code, "message": message}
    if data is not None:
        error["data"] = data
    return {"jsonrpc": "2.0", "id": request_id, "error": error}


class Server:
    """Stateful handler for one stdio JSON-RPC session."""

    def __init__(self, catalog: Optional[Catalog] = None):
        self.catalog = catalog or Catalog.bundled()
        self.initialized = False

    # -- public entry point --------------------------------------------------

    def handle_message(self, message: Any) -> Optional[Dict[str, Any]]:
        """Handle one decoded JSON-RPC message. Returns None for notifications."""
        if not isinstance(message, dict):
            return _error(None, INVALID_REQUEST, "request must be a JSON object")
        request_id = message.get("id")
        method = message.get("method")
        if not isinstance(method, str):
            return _error(request_id, INVALID_REQUEST, "missing 'method'")
        if "jsonrpc" in message and message["jsonrpc"] != "2.0":
            return _error(request_id, INVALID_REQUEST, "unsupported jsonrpc version")
        params = message.get("params")
        if params is None:
            params = {}
        if not isinstance(params, dict):
            return _error(request_id, INVALID_PARAMS, "'params' must be an object")

        if method == "initialize":
            return self._initialize(request_id, params)
        if method == "notifications/initialized":
            self.initialized = True
            return None
        if method == "ping":
            return _result(request_id, {})
        if method == "tools/list":
            return _result(request_id, {"tools": TOOL_DEFINITIONS})
        if method == "tools/call":
            return self._tool_call(request_id, params)
        return _error(request_id, METHOD_NOT_FOUND, f"method not found: {method}")

    # -- handlers -------------------------------------------------------------

    def _initialize(self, request_id: Any, params: Dict[str, Any]) -> Dict[str, Any]:
        requested = params.get("protocolVersion")
        version = requested if requested in SUPPORTED_PROTOCOL_VERSIONS else PROTOCOL_VERSION
        return _result(
            request_id,
            {
                "protocolVersion": version,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {
                    "name": SERVER_NAME,
                    "version": __version__,
                    "implementationStatus": (
                        "MCP-compatible subset over stdio "
                        "(initialize, notifications/initialized, ping, tools/list, tools/call); "
                        "validated only by this project's stdlib unit tests, not against an "
                        "official MCP client SDK."
                    ),
                    "commercialInterest": CATALOG_PROVENANCE["commercial_interest"],
                },
                "instructions": COMMERCIAL_DISCLOSURE,
            },
        )

    def _tool_call(self, request_id: Any, params: Dict[str, Any]) -> Dict[str, Any]:
        name = params.get("name")
        if not isinstance(name, str) or not name:
            return _error(request_id, INVALID_PARAMS, "tools/call requires a string 'name'")
        arguments = params.get("arguments", {})
        if not isinstance(arguments, dict):
            return _error(request_id, INVALID_PARAMS, "'arguments' must be an object")
        try:
            payload = self.catalog.call_tool(name, arguments)
        except CatalogError as exc:
            return _result(
                request_id,
                {
                    "isError": True,
                    "content": [{"type": "text", "text": str(exc)}],
                    "structuredContent": {"error": str(exc)},
                },
            )
        text = json.dumps(payload, ensure_ascii=False, indent=2)
        return _result(
            request_id,
            {
                "isError": False,
                "content": [{"type": "text", "text": text}],
                "structuredContent": payload,
            },
        )


def serve_stdio(catalog: Optional[Catalog] = None, stdin: Optional[TextIO] = None, stdout: Optional[TextIO] = None) -> None:
    """Run the newline-delimited JSON-RPC 2.0 loop until stdin closes."""
    server = Server(catalog)
    stdin = stdin if stdin is not None else sys.stdin
    stdout = stdout if stdout is not None else sys.stdout
    for line in stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            response = _error(None, PARSE_ERROR, "invalid JSON")
        else:
            response = server.handle_message(message)
        if response is not None:
            stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            stdout.flush()


__all__ = ["Server", "serve_stdio", "PROTOCOL_VERSION", "SERVER_NAME"]