"""M02 offline authorization reference; not an identity provider or live server."""
from dataclasses import dataclass
from .core import ContractError

@dataclass(frozen=True)
class FixtureGrant:
    action: str
    organization: str
    department: str | None
    fields: frozenset[str]

@dataclass(frozen=True)
class FixturePrincipal:
    principal: str
    grants: tuple[FixtureGrant, ...]
    data_mode: str = "fixture"

def authorized_rows(principal, rows, *, action, fields, filters=None):
    """Apply row AND field grants before filtering or projection.
    Caller must supply trusted fixture grants, never grants from request payload.
    No wildcard implicit scope; organization-level grants explicitly use department=None.
    """
    if not isinstance(principal, FixturePrincipal) or principal.data_mode != "fixture":
        raise ContractError("fixture principal required")
    if action not in ("read", "export", "compare"):
        raise ContractError("unsupported action")
    fields=tuple(fields); filters=dict(filters or {})
    if not fields or len(set(fields))!=len(fields) or any(not isinstance(f,str) or not f for f in fields):
        raise ContractError("explicit unique fields required")
    required=set(fields)|set(filters)
    grants=[g for g in principal.grants if g.action==action and required<=g.fields]
    if not grants: raise ContractError("action or field access denied")
    result=[]
    for row in rows:
        if row.get("data_mode")!="fixture": raise ContractError("fixture row required")
        org,department=row.get("organization_id"),row.get("department_id")
        if not org or not any(g.organization==org and (g.department is None or g.department==department) for g in grants):
            continue
        if any(field not in row for field in required): raise ContractError("authorized field missing")
        if all(row[k]==v for k,v in filters.items()):
            from copy import deepcopy
            result.append({k:deepcopy(row[k]) for k in fields})
    return result

def authorize_change(principal, *, action, organization, department):
    """Explicit scope for configuration changes; no role names implicitly grant rights."""
    if not isinstance(principal,FixturePrincipal) or principal.data_mode!="fixture":
        raise ContractError("fixture principal required")
    if action not in ("edit_priority","edit_mapping"):
        raise ContractError("unknown change action")
    if not organization or not any(g.action==action and g.organization==organization and
               (g.department is None or g.department==department) for g in principal.grants):
        raise ContractError("change denied")
    return True
