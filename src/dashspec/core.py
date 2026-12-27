"""Pure candidate configuration and module registry; no I/O to source systems."""
from __future__ import annotations
import json
import math
from pathlib import Path
from typing import Any

CONTRACT_VERSION = "0.1.0"
PROFILES = frozenset(("demo", "test", "production"))
SOURCE_CHANNELS = {"SRC-POLL": {"POLL"}, "SRC-GUARD": {"GUARD"}, "SRC-SESS": {"SESS-COUNT", "SESS-FLEX"}}

class ContractError(ValueError):
    pass

def require_version(version: str) -> None:
    if version != CONTRACT_VERSION:
        raise ContractError("unsupported contract version")

def load_registry(path: Path) -> list[dict[str, Any]]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    by_id = {r["id"]: r for r in rows}
    if len(rows) != len(by_id) or set(by_id) != {f"M{i:02}" for i in range(27)}:
        raise ContractError("registry must contain exactly 27 distinct modules")
    def visit(i: str, chain: set[str]) -> None:
        if i in chain or i not in by_id:
            raise ContractError("unknown or cyclic dependency")
        require_version(by_id[i]["version"])
        for dep in by_id[i]["depends_on"]:
            visit(dep, chain | {i})
    for i in by_id:
        visit(i, set())
    return rows

def navigation(registry: list[dict[str, Any]], enabled: set[str], profile: str) -> list[str]:
    if profile not in PROFILES or profile == "production":
        raise ContractError("production unavailable in this candidate")
    known = {r["id"]:r for r in registry}
    if not enabled <= known.keys():
        raise ContractError("unknown module")
    for i in enabled:
        if not set(known[i]["depends_on"]) <= enabled:
            raise ContractError("disabled dependency")
    return [r["id"] for r in registry if r["id"] in enabled]

def validate_source(source: str, channel: str, *, fixture: bool, profile: str) -> None:
    if not isinstance(source,str) or not isinstance(channel,str) or source not in SOURCE_CHANNELS or channel not in SOURCE_CHANNELS[source]:
        raise ContractError("source/channel mismatch")
    if profile not in PROFILES or (fixture and profile == "production"):
        raise ContractError("fixture not permitted in production")

def validate_number(value: float | None) -> None:
    if value is None:
        return
    try:
        finite=not isinstance(value,bool) and isinstance(value,(float,int)) and math.isfinite(value)
    except OverflowError:
        finite=False
    if not finite:
        raise ContractError("metric must be finite numeric or unknown/null")

def effective_settings(registry: dict, scopes: list[dict]) -> dict:
    """Resolve settings in caller-supplied ordered scopes; ACL/storage belong to M02/M01."""
    values = {}
    for key, definition in registry.items():
        values[key] = definition["default"]
    for scope in scopes:
        for key, value in scope.items():
            if key not in registry:
                raise ContractError("unknown setting")
            rule = registry[key]
            if rule["type"] == "integer":
                if type(value) is not int or not rule["minimum"] <= value <= rule["maximum"]:
                    raise ContractError("setting out of range")
            elif rule["type"] == "enum":
                if value not in rule["values"]:
                    raise ContractError("invalid choice")
            else:
                raise ContractError("unknown setting type")
            values[key] = value
    return values

def page(items: list, offset: int, limit: int, maximum: int) -> dict:
    if any(type(v) is not int for v in (offset, limit, maximum)) or offset < 0 or not 1 <= limit <= maximum:
        raise ContractError("invalid page bounds")
    data = items[offset:offset + limit]
    return {"items": data, "offset": offset, "limit": limit, "total": len(items), "next_offset": offset + len(data) if offset + len(data) < len(items) else None}
