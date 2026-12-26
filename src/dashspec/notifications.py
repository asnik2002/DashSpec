"""M20 fixture incident transitions; no recipient or transport integration."""
from dataclasses import dataclass,replace
from datetime import datetime,timedelta
from .core import ContractError,validate_source,validate_number
from .intervals import utc

@dataclass(frozen=True)
class Incident:
    key:tuple
    opened_at:datetime
    updated_at:datetime
    status:str
    last_notice:datetime
    notices:int
    escalated:bool=False

def evaluate(current,*,organization,source,channel,rule_id,subject,used,capacity,
             threshold_percent,now,suppress_seconds,escalate_seconds,enabled,data_mode):
    validate_source(source,channel,fixture=True,profile="test")
    now=utc(now)
    if data_mode!="fixture" or not all(isinstance(x,str) and x for x in (organization,rule_id,subject)) or type(enabled) is not bool:
        raise ContractError("fixture policy required")
    for x in (used,capacity,threshold_percent):
        validate_number(x)
        if x is not None and x<0:raise ContractError("negative threshold/value")
    if threshold_percent is None or threshold_percent>100 or any(type(x) is not int or x<1 for x in (suppress_seconds,escalate_seconds)):
        raise ContractError("invalid local notification policy")
    key=(organization,source,channel,rule_id,subject)
    if current and (current.key!=key or now<current.updated_at):raise ContractError("incident scope/time mismatch")
    if not enabled:return current,"disabled"
    if used is None or capacity is None or capacity<=0:return current,"unknown"
    if used*100/capacity<threshold_percent:
        return (replace(current,status="resolved",updated_at=now) if current else None),"resolved"
    if current is None or current.status=="resolved":return Incident(key,now,now,"open",now,1),"local_open"
    if current.status=="acknowledged":return replace(current,updated_at=now),"acknowledged"
    if not current.escalated and now-current.opened_at>=timedelta(seconds=escalate_seconds):
        return replace(current,updated_at=now,last_notice=now,notices=current.notices+1,escalated=True),"local_escalation"
    if now-current.last_notice<timedelta(seconds=suppress_seconds):
        return replace(current,updated_at=now),"suppressed"
    return replace(current,updated_at=now,last_notice=now,notices=current.notices+1),"local_repeat"

def acknowledge(current,now):
    now=utc(now)
    if current.status!="open" or now<current.updated_at:raise ContractError("incident not open or stale")
    return replace(current,status="acknowledged",updated_at=now)
