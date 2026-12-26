"""M07: reference calculations on explicit intervals; poll points never imply duration."""
from datetime import datetime, timezone
from .core import ContractError

def utc(t):
    if not isinstance(t, datetime) or t.tzinfo is None or t.utcoffset() is None:
        raise ContractError("aware datetime required")
    return t.astimezone(timezone.utc)

def summarize_intervals(intervals, start, end, *, complete_coverage):
    """Confirmed, uniquely identified process intervals in a requested half-open window.
    For partial coverage, totals and peak are observed lower bounds, not exact totals.
    Empty complete coverage is a valid zero. Empty unknown coverage is unknown.
    """
    start,end=utc(start),utc(end)
    if start>=end or type(complete_coverage) is not bool:
        raise ContractError("invalid window or coverage")
    events={}; seen={}
    for row in intervals:
        if row.get("data_mode")!="fixture" or row.get("kind")!="confirmed_interval":
            raise ContractError("only explicitly confirmed fixture intervals")
        identity=row.get("interval_id")
        if not isinstance(identity,str) or not identity: raise ContractError("interval identity required")
        a,b=utc(row["start"]),utc(row["end"])
        if a>=b: raise ContractError("invalid half-open interval")
        if identity in seen:
            if seen[identity]!=(a,b): raise ContractError("resolve interval revisions before aggregation")
            continue
        seen[identity]=(a,b)
        a,b=max(a,start),min(b,end)
        if a<b:
            events[a]=events.get(a,0)+1
            events[b]=events.get(b,0)-1
    n=peak=0; elapsed=union=0.0; prev=start
    for moment,delta in sorted(events.items()):
        length=(moment-prev).total_seconds()
        elapsed+=n*length
        if n: union+=length
        n+=delta; peak=max(peak,n); prev=moment
    total=(end-start).total_seconds()
    known = bool(events) or complete_coverage
    return {"process_seconds":elapsed if known else None,"union_seconds":union if known else None,
            "peak":peak if known else None,"idle_seconds":total-union if complete_coverage else None,
            "unknown_seconds":0.0 if complete_coverage else total-union,
            "quality":"confirmed" if complete_coverage else "lower_bound"}

def observed_poll_points(rows):
    """Preserve observed CPU and explicit unknown; no inferred process identity or intervals."""
    result=[]
    for row in rows:
        if row.get("data_mode")!="fixture" or (row.get("source_id"),row.get("channel_id"))!=("SRC-POLL","POLL"):
            raise ContractError("poll fixture required")
        result.append({"event_key":row["event_key"],"event_time_utc":row["event_time_utc"],
                       "cpu_percent":row["normalized"]["cpu_percent"],"duration_seconds":None})
    return result
