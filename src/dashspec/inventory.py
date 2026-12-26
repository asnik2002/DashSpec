"""M04 reference algorithms from explicit authorized inventory fixtures; no scanner."""
from dataclasses import dataclass
from datetime import datetime
from .core import ContractError,validate_source
from .intervals import utc

@dataclass(frozen=True)
class InventoryEvent:
    event_id:str
    organization:str
    device:str
    product:str
    version:str
    source:str
    channel:str
    kind:str
    event_at:datetime
    recorded_at:datetime
    revision:int
    data_mode:str="fixture"

def inventory_as_of(events, *, organization,source,channel,event_at,as_of):
    """Resolve event revisions first, then reconstruct explicit install/remove timeline.
    No snapshot absence is interpreted as removal; same-time contradictory events unknown.
    """
    validate_source(source,channel,fixture=True,profile="test")
    event_at,as_of=utc(event_at),utc(as_of)
    if event_at>as_of:raise ContractError("event time after as-of")
    by_id={}
    for e in events:
        if not isinstance(e,InventoryEvent) or e.data_mode!="fixture":raise ContractError("fixture event required")
        validate_source(e.source,e.channel,fixture=True,profile="test")
        if not all(isinstance(v,str) and v for v in (e.event_id,e.organization,e.device,e.product,e.version)) or e.kind not in ("install","remove","seen"):
            raise ContractError("invalid inventory identity or event")
        if type(e.revision) is not int or e.revision<1 or utc(e.event_at)>utc(e.recorded_at):raise ContractError("invalid event version/time")
        if (e.organization,e.source,e.channel)!=(organization,source,channel) or utc(e.recorded_at)>as_of:continue
        old=by_id.get(e.event_id)
        if old and old.revision==e.revision and old!=e:raise ContractError("conflicting inventory revision")
        if old is None or e.revision>old.revision:by_id[e.event_id]=e
    groups={}
    for e in by_id.values():
        if utc(e.event_at)<=event_at:groups.setdefault((e.device,e.product,e.version),[]).append(e)
    result=[]
    for key,items in sorted(groups.items()):
        timeline={}
        for e in items:timeline.setdefault(utc(e.event_at),[]).append(e)
        state="unknown";last_seen=None
        for stamp,rows in sorted(timeline.items()):
            kinds={e.kind for e in rows}
            if "seen" in kinds or "install" in kinds:last_seen=stamp
            if {"install","remove"}<=kinds or ("remove" in kinds and "seen" in kinds):state="conflict"
            elif "remove" in kinds:state="removed"
            elif "install" in kinds:state="installed"
            elif state in ("removed","conflict"):state="conflict"
        result.append({"device":key[0],"product":key[1],"version":key[2],"state":state,
                       "last_seen":last_seen,"source":(source,channel),
                       "evidence":tuple(sorted((x.event_id,x.revision) for x in items))})
    return result

def usage_classification(*,installed,observed_use,coverage_complete,period_closed):
    """Only explicit complete closed coverage supports nonuse. Seen != installed."""
    if installed not in ("installed","removed","unknown","conflict") or any(type(v) is not bool for v in (observed_use,coverage_complete,period_closed)):
        raise ContractError("explicit inventory and coverage required")
    if observed_use:return "used"
    if installed=="installed" and coverage_complete and period_closed:return "unused"
    return "unknown"

def lifecycle_status(*,at,eol,eos,allowed):
    """Policy dates explicitly supplied; absent policy remains unknown."""
    at=utc(at)
    if allowed is not None and type(allowed) is not bool:raise ContractError("invalid allow policy")
    return {"authorization":"unknown" if allowed is None else "allowed" if allowed else "not_allowed",
            "eol":"unknown" if eol is None else "reached" if at>=utc(eol) else "future",
            "eos":"unknown" if eos is None else "reached" if at>=utc(eos) else "future"}
