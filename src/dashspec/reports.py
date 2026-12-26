"""M19 fixture report snapshot; trusted row/field grants required at creation and delivery."""
import json
from hashlib import sha256
from .core import ContractError
from .access import authorized_rows

def _encode(value):
    return json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode("utf-8")

def snapshot_report(principal,rows,*,fields,filters,data_version,metric_versions,report_id):
    if not report_id or not data_version or not metric_versions:raise ContractError("explicit report version required")
    # Keep stored snapshot scope internally for re-authorization at delivery. These
    # fields must be explicitly authorized too; never trust a caller-supplied scope.
    required=tuple(dict.fromkeys((*fields,"organization_id","department_id","day_status","data_mode")))
    selected=authorized_rows(principal,rows,action="export",fields=required,filters=filters)
    if any(r["day_status"] not in ("closed","corrected","provisional","awaiting_close","incomplete") for r in selected):raise ContractError("invalid day status")
    if not fields or len(set(fields))!=len(fields):raise ContractError("invalid report fields")
    payload={"report_id":report_id,"data_version":data_version,"metric_versions":metric_versions,
             "fields":list(dict.fromkeys((*fields,"day_status"))),"filters":filters,"rows":selected}
    encoded=_encode(payload)
    return encoded,sha256(encoded).hexdigest()

def deliver_json(principal,encoded,expected_digest):
    if sha256(encoded).hexdigest()!=expected_digest:raise ContractError("snapshot integrity mismatch")
    snap=json.loads(encoded)
    required=tuple(dict.fromkeys((*snap["fields"],"organization_id","department_id","data_mode")))
    allowed=authorized_rows(principal,snap["rows"],action="export",fields=required)
    if len(allowed)!=len(snap["rows"]):raise ContractError("snapshot no longer fully authorized")
    result={k:v for k,v in snap.items() if k not in ("rows","filters")}
    result["rows"]=[{k:r[k] for k in snap["fields"]} for r in allowed]
    return _encode(result)
