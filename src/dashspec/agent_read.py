"""M06 candidate SELECT planner; no connection, execution, or assumed source schema."""
from dataclasses import dataclass
from datetime import datetime, timezone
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

def _comparison_time(value):
    """Compare instants, including opposite DST folds; keep SQL parameters unchanged."""
    if not isinstance(value, datetime):
        raise ContractError("invalid timestamp")
    try:
        if value.tzinfo is None:
            return False, value
        if value.utcoffset() is None:
            raise ContractError("ambiguous timezone awareness")
        return True, value.astimezone(timezone.utc)
    except (ValueError, TypeError, OverflowError) as exc:
        raise ContractError("invalid timestamp offset") from exc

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
    aware, lower = _comparison_time(start)
    end_aware, upper = _comparison_time(end)
    if aware != end_aware or lower >= upper:
        raise ContractError("invalid timestamp bounds")
    required={"user_name","computer_name","executable_name","sample_time","cpu_percent"}
    if not isinstance(mapping.columns,tuple) or len(mapping.columns)!=len(required) or any(
        not isinstance(pair,tuple) or len(pair)!=2 or not all(isinstance(x,str) for x in pair)
        for pair in mapping.columns
    ) or {k for k,v in mapping.columns}!=required:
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
        if not isinstance(after,tuple) or len(after)!=2 or type(after[1]) not in (str,int):
            raise ContractError("invalid keyset cursor")
        cursor_aware, cursor_time = _comparison_time(after[0])
        if cursor_aware != aware or not lower <= cursor_time < upper or (
            isinstance(after[1],str) and (not after[1].strip() or any(0xD800<=ord(c)<=0xDFFF for c in after[1]))
        ):
            raise ContractError("invalid keyset cursor")
        sql+=f" AND ({stamp} > ? OR ({stamp} = ? AND {key} > ?))"
        params.extend((after[0],after[0],after[1]))
    sql+=f" ORDER BY {stamp}, {key}"
    return {"sql":sql,"parameters":tuple(params),"data_mode":"fixture",
            "ordering_kind":mapping.ordering_kind,"requires_overlap_reconciliation":mapping.ordering_kind=="event_time",
            "execution":"NOT RUN"}
