"""M02 offline authorization reference; not an identity provider or live server."""
from dataclasses import dataclass
from .core import ContractError, validate_number
from copy import deepcopy
from collections.abc import Mapping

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

_ROW_ACTIONS=("read","export","compare")
_CHANGE_ACTIONS=("edit_priority","edit_mapping")

def _identifier(value):
    return isinstance(value,str) and bool(value.strip())

def validate_principal(principal):
    """Validate fixture authorization context as a whole, even unused grants."""
    if not isinstance(principal,FixturePrincipal) or principal.data_mode!="fixture" or not _identifier(principal.principal) or not isinstance(principal.grants,tuple):
        raise ContractError("fixture principal required")
    for g in principal.grants:
        if (not isinstance(g,FixtureGrant) or g.action not in (*_ROW_ACTIONS,*_CHANGE_ACTIONS)
                or not _identifier(g.organization) or (g.department is not None and not _identifier(g.department))
                or not isinstance(g.fields,frozenset) or any(not _identifier(f) for f in g.fields)):
            raise ContractError("invalid fixture grant")
    return principal

def _predicate_scalar(value):
    """Fixture equality predicates are JSON scalars, never implicit expressions."""
    if value is None or type(value) in (str, bool):
        return
    if type(value) in (int, float):
        validate_number(value)
        return
    raise ContractError("invalid filter scalar")

def _predicate_equal(actual, expected):
    _predicate_scalar(actual)
    # Python's bool is an int subclass (True == 1); never coerce typed predicates.
    if type(actual) in (int, float) and type(expected) in (int, float):
        return actual == expected
    return type(actual) is type(expected) and actual == expected

def eligible_grants(principal, *, action, fields, filters=None):
    validate_principal(principal)
    if action not in _ROW_ACTIONS:
        raise ContractError("unsupported action")
    if isinstance(fields,(str,bytes)) or not isinstance(fields,(tuple,list)):
        raise ContractError("explicit unique fields required")
    if not fields or any(not _identifier(f) for f in fields) or len(set(fields))!=len(fields):
        raise ContractError("explicit unique fields required")
    if filters is not None and (not isinstance(filters,Mapping) or any(not _identifier(k) for k in filters)):
        raise ContractError("invalid filters")
    for value in (filters or {}).values():
        _predicate_scalar(value)
    required=set(fields)|set(filters or {})
    grants=tuple(g for g in principal.grants if g.action==action and required<=g.fields)
    if not grants:
        raise ContractError("action or field access denied")
    return grants

def require_scoped_grants(principal, *, action, fields, filters, organization, department=None):
    """Reject an explicitly requested forbidden scope before looking at any rows.

    Department omitted means a query over the caller's eligible departments in
    that organization, not an organization-wide privilege.
    """
    if not _identifier(organization) or (department is not None and not _identifier(department)):
        raise ContractError("explicit query scope required")
    grants=eligible_grants(principal,action=action,fields=fields,filters=filters)
    if not any(g.organization==organization and
               (department is None or g.department is None or g.department==department)
               for g in grants):
        raise ContractError("query scope denied")
    return grants

def authorized_rows(principal, rows, *, action, fields, filters=None):
    """Apply row AND field grants before filtering or projection.
    Caller must supply trusted fixture grants, never grants from request payload.
    Organization-level grants explicitly use department=None; rows require real scope IDs.
    """
    grants=eligible_grants(principal,action=action,fields=fields,filters=filters)
    filters=dict(filters or {})
    required=set(fields)|set(filters)
    result=[]
    for row in rows:
        if not isinstance(row,Mapping) or row.get("data_mode")!="fixture":
            raise ContractError("fixture row required")
        org,department=row.get("organization_id"),row.get("department_id")
        if not _identifier(org) or not _identifier(department):
            raise ContractError("explicit fixture row scope required")
        if not any(g.organization==org and (g.department is None or g.department==department) for g in grants):
            continue
        if any(field not in row for field in required):
            raise ContractError("authorized field missing")
        if all(_predicate_equal(row[k],v) for k,v in filters.items()):
            result.append({k:deepcopy(row[k]) for k in fields})
    return result

def authorize_change(principal, *, action, organization, department):
    """Explicit scope for configuration changes; no role names implicitly grant rights."""
    validate_principal(principal)
    if action not in _CHANGE_ACTIONS:
        raise ContractError("unknown change action")
    if not _identifier(organization) or (department is not None and not _identifier(department)) or not any(
            g.action==action and g.organization==organization and
            (g.department is None or g.department==department) for g in principal.grants):
        raise ContractError("change denied")
    return True
