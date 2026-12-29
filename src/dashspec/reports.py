"""M19 fixture report snapshot; trusted digest and grants required at delivery."""
import json
from hashlib import sha256
from .core import ContractError, validate_number
from .access import authorized_rows, eligible_grants, _identifier

_INTERNAL=("organization_id","department_id","day_status","data_mode")
_STATES=("closed","corrected","provisional","awaiting_close","incomplete")

def _encode(value):
    try:
        return json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode("utf-8")
    except (TypeError,ValueError,OverflowError) as e:
        raise ContractError("invalid report payload") from e

def _required(fields,filters):
    if not isinstance(fields,(tuple,list)) or not fields or any(not _identifier(f) for f in fields) or len(set(fields))!=len(fields):
        raise ContractError("invalid report fields")
    if not isinstance(filters,dict) or any(not _identifier(k) for k in filters):
        raise ContractError("invalid report filters")
    if any(k in filters and not _identifier(filters[k]) for k in ("organization_id","department_id")):
        raise ContractError("explicit report scope IDs required")
    return tuple(dict.fromkeys((*fields,*_INTERNAL,*filters)))

def _versions(report_id,data_version,metric_versions):
    if not _identifier(report_id) or not _identifier(data_version) or not isinstance(metric_versions,dict) or not metric_versions or any(not _identifier(k) or not _identifier(v) for k,v in metric_versions.items()):
        raise ContractError("explicit report version required")

def _scopes(grants,filters):
    # Results disclose absence too. Record the authorized search universe,
    # narrowed only by explicit scope filters, and recheck it before delivery.
    org=filters.get("organization_id")
    dept=filters.get("department_id")
    return sorted({(g.organization,g.department if g.department is not None else dept)
                   for g in grants if (org is None or org==g.organization) and
                   (dept is None or g.department is None or dept==g.department)},
                  key=lambda x:(x[0],x[1] is not None,x[1] or ""))

def snapshot_report(principal,rows,*,fields,filters,data_version,metric_versions,report_id):
    _versions(report_id,data_version,metric_versions)
    required=_required(fields,filters)
    grants=eligible_grants(principal,action="export",fields=required,filters=filters)
    scopes=_scopes(grants,filters)
    if not scopes:
        raise ContractError("report scope denied")
    # Retain predicate columns internally; never return them unless requested.
    selected=authorized_rows(principal,rows,action="export",fields=required,filters=filters)
    if any(r["day_status"] not in _STATES for r in selected):
        raise ContractError("invalid day status")
    payload={"report_id":report_id,"data_version":data_version,"metric_versions":metric_versions,
             "fields":list(dict.fromkeys((*fields,"day_status"))),"filters":filters,"rows":selected,
             "search_scopes": scopes}
    encoded=_encode(payload)
    return encoded,sha256(encoded).hexdigest()

def _unique_json_object(pairs):
    result={}
    for key,value in pairs:
        if key in result:
            raise ContractError("duplicate snapshot JSON key")
        result[key]=value
    return result

def _reject_json_constant(value):
    raise ContractError("non-finite snapshot JSON value")

def _finite_json_float(value):
    number=float(value)
    validate_number(number)
    return number

def deliver_json(principal,encoded,expected_digest):
    if not isinstance(encoded,bytes) or sha256(encoded).hexdigest()!=expected_digest:
        raise ContractError("snapshot integrity mismatch")
    try:
        snap=json.loads(encoded,object_pairs_hook=_unique_json_object,parse_constant=_reject_json_constant,
                        parse_float=_finite_json_float)
    except (ValueError,UnicodeError) as e:
        raise ContractError("invalid snapshot") from e
    if not isinstance(snap,dict) or not {"report_id","data_version","metric_versions","fields","filters","rows"}<=snap.keys() or not isinstance(snap["rows"],list):
        raise ContractError("invalid snapshot")
    _versions(snap["report_id"],snap["data_version"],snap["metric_versions"])
    required=_required(snap["fields"],snap["filters"])
    if "day_status" not in snap["fields"]:
        raise ContractError("day status required")
    grants=eligible_grants(principal,action="export",fields=required,filters=snap["filters"])
    scopes=snap.get("search_scopes")
    if not isinstance(scopes,list) or not scopes:
        raise ContractError("snapshot scope missing; regenerate")
    recorded=set()
    org=snap["filters"].get("organization_id")
    dept=snap["filters"].get("department_id")
    for scope in scopes:
        if (not isinstance(scope,list) or len(scope)!=2 or not _identifier(scope[0])
                or (scope[1] is not None and not _identifier(scope[1]))
                or (org is not None and scope[0]!=org)
                or (dept is not None and scope[1]!=dept)
                or not any(g.organization==scope[0] and (g.department is None or g.department==scope[1]) for g in grants)):
            raise ContractError("snapshot search scope no longer authorized")
        if tuple(scope) in recorded:
            raise ContractError("duplicate snapshot scope")
        recorded.add(tuple(scope))
    # Never deliver a row outside the search universe recorded at creation, even
    # when the current recipient has a wider grant. Detect malformed snapshots.
    for row in snap["rows"]:
        if not isinstance(row,dict) or not any(row.get("organization_id")==o and
                (d is None or row.get("department_id")==d) for o,d in recorded):
            raise ContractError("snapshot row outside recorded search scope")
    allowed=authorized_rows(principal,snap["rows"],action="export",fields=required,filters=snap["filters"])
    if len(allowed)!=len(snap["rows"]) or any(r["day_status"] not in _STATES for r in allowed):
        raise ContractError("snapshot no longer fully authorized")
    # Explicit allow-list: no internal scope, predicate fields or arbitrary metadata.
    result={k:snap[k] for k in ("report_id","data_version","metric_versions","fields")}
    result["rows"]=[{k:r[k] for k in snap["fields"]} for r in allowed]
    return _encode(result)
