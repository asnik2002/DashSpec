"""M21 fixture external-dimension import. Never an additional telemetry source or network client."""
from copy import deepcopy
from hashlib import sha256
import json
from .core import ContractError

KINDS={"directory","hr","cmdb","itsm","erp","procurement","project"}

def _digest(v):
    return sha256(json.dumps(v,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()).hexdigest()

def apply_dimension_page(state,*,connector,kind,scope,mapping_version,field_map,allowed_fields,
                         batch_id,cursor_before,cursor_after,rows,complete=True,preview=False,data_mode):
    """Pure reference of an atomic read-only metadata import. Opaque cursors, explicit
    field allowlist, exact external identity within connector/scope. No delete on absence.
    """
    if data_mode!="fixture" or kind not in KINDS or any(not isinstance(x,str) or not x for x in (connector,scope,mapping_version,batch_id)):
        raise ContractError("fixture connector identity required")
    if type(complete) is not bool or type(preview) is not bool:raise ContractError("explicit mode required")
    if not isinstance(field_map,dict) or "external_id" not in field_map or "external_revision" not in field_map or set(field_map)-set(allowed_fields):
        raise ContractError("explicit unique allowlisted mapping required")
    if any(not isinstance(x,str) or not x for x in (*field_map,*field_map.values())) or len(set(field_map.values()))!=len(field_map):raise ContractError("invalid field mapping")
    for c in (cursor_before,cursor_after):
        if c is not None and (not isinstance(c,str) or len(c)>512):raise ContractError("invalid cursor")
    channel=(connector,kind,scope)
    mapped=[]
    for row in rows:
        if not isinstance(row,dict) or row.get("data_mode")!="fixture":raise ContractError("fixture row required")
        if any(v not in row for v in field_map.values()):raise ContractError("missing mapped field")
        record={k:deepcopy(row[v]) for k,v in field_map.items()}
        if not isinstance(record["external_id"],str) or not record["external_id"] or type(record["external_revision"]) is not int or record["external_revision"]<1:
            raise ContractError("invalid source identity/revision")
        mapped.append(record)
    signature=_digest([channel,mapping_version,cursor_before,cursor_after,mapped,complete])
    previous=state["batches"].get((channel,batch_id))
    if previous:
        if previous["signature"]!=signature:raise ContractError("conflicting batch replay")
        return deepcopy(state),deepcopy(previous)
    if state["cursors"].get(channel)!=cursor_before:raise ContractError("stale cursor")
    result={"signature":signature,"status":"complete" if complete else "failed","new_revisions":0,"duplicates":0}
    new=deepcopy(state)
    if complete:
        for row in mapped:
            key=(*channel,row["external_id"],row["external_revision"],mapping_version)
            old=new["records"].get(key)
            if old is not None:
                if old!=row:raise ContractError("conflicting dimension revision")
                result["duplicates"]+=1
            else:new["records"][key]=row;result["new_revisions"]+=1
        new["cursors"][channel]=cursor_after
    new["batches"][(channel,batch_id)]=result
    return (deepcopy(state) if preview else new),deepcopy(result)

def empty_dimension_state():
    return {"records":{},"cursors":{},"batches":{}}
