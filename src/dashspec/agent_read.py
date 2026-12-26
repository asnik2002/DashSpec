"""M06 candidate SELECT planner; no connection, execution, or assumed source schema."""
from dataclasses import dataclass
from datetime import datetime
import re
from .core import ContractError

def ident(s):
    # Conservative supported identifier subset; qualified name supplied as separate fields.
    if not isinstance(s,str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,127}",s):
        raise ContractError("unsupported configured SQL identifier")
    return "["+s+"]"

@dataclass(frozen=True)
class ReadMapping:
    schema:str
    table:str
    columns:tuple[tuple[str,str],...]
    stable_id:str
    ordering_time:str
    ordering_kind:str
    key_confirmed:bool
    data_mode:str="fixture"

def plan_agent_page(mapping,*,start,end,limit,after=None):
    """Build one bounded, parameterized SELECT, with deterministic keyset.
    Requires an explicitly confirmed unique immutable tie-break key. Without a real
    modification watermark, event_time windows must be reread for late arrivals.
    Database timezone/type conversion is deliberately outside this planner.
    """
    if not isinstance(mapping,ReadMapping) or mapping.data_mode!="fixture" or mapping.key_confirmed is not True:
        raise ContractError("fixture, confirmed key mapping required")
    if mapping.ordering_kind not in ("modified_time","event_time"):
        raise ContractError("unknown ordering semantics")
    if type(limit) is not int or not 1<=limit<=100000 or not isinstance(start,datetime) or not isinstance(end,datetime):
        raise ContractError("explicit bounded read required")
    if (start.tzinfo is None)!=(end.tzinfo is None) or start>=end:
        raise ContractError("invalid timestamp bounds")
    required={"user_name","computer_name","executable_name","sample_time","cpu_percent"}
    if len(mapping.columns)!=len(required) or {k for k,v in mapping.columns}!=required:
        raise ContractError("exact five logical aliases required")
    for k,v in mapping.columns:ident(k);ident(v)
    ident(mapping.stable_id);ident(mapping.ordering_time)
    if len({v.lower() for k,v in mapping.columns})!=len(required):
        raise ContractError("duplicate physical column")
    if mapping.stable_id.lower()==mapping.ordering_time.lower():raise ContractError("distinct ordering and key required")
    table=ident(mapping.schema)+"."+ident(mapping.table)
    key,stamp=ident(mapping.stable_id),ident(mapping.ordering_time)
    projection=", ".join(ident(v)+" AS "+ident(k) for k,v in mapping.columns)
    sql=f"SELECT TOP (?) {projection}, {key} AS [source_record_id], {stamp} AS [cursor_time] FROM {table} WHERE {stamp} >= ? AND {stamp} < ?"
    params=[limit,start,end]
    if after is not None:
        if not isinstance(after,tuple) or len(after)!=2 or not isinstance(after[0],datetime) or (after[0].tzinfo is None)!=(start.tzinfo is None) or not start<=after[0]<end or type(after[1]) not in (str,int):
            raise ContractError("invalid keyset cursor")
        sql+=f" AND ({stamp} > ? OR ({stamp} = ? AND {key} > ?))"
        params.extend((after[0],after[0],after[1]))
    sql+=f" ORDER BY {stamp}, {key}"
    return {"sql":sql,"parameters":tuple(params),"data_mode":"fixture",
            "ordering_kind":mapping.ordering_kind,"requires_overlap_reconciliation":mapping.ordering_kind=="event_time",
            "execution":"NOT RUN"}
