"""M07: confirmed intervals and separately labelled user-approved poll presence estimates."""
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


def estimate_poll_presence(rows):
    """Fixture-only, user-approved estimate, not confirmed intervals.
    For timestamp T, assume presence over (T-5m,T]; contiguous slots merge per
    user+computer+executable. Missing rows break estimates, not proof of closure.
    CPU=0 is presence; overlapping user's slots across devices/apps count once.
    """
    from datetime import timedelta
    step = timedelta(minutes=5)
    groups, unique_user_slots = {}, set()
    for row in rows:
        if row.get("data_mode") != "fixture" or (row.get("source_id"), row.get("channel_id")) != ("SRC-POLL", "POLL"):
            raise ContractError("poll fixture required")
        status = row.get("day_status")
        if status not in ("provisional","awaiting_close","closed","corrected","incomplete"):
            raise ContractError("explicit POLL maturity required")
        normalized = row.get("normalized", {})
        if not isinstance(normalized,dict):
            raise ContractError("normalized POLL record required")
        key = tuple(normalized.get(k) for k in ("user_name", "computer_name", "executable_name"))
        if any(not isinstance(v, str) or not v.strip() for v in key):
            raise ContractError("poll identity required")
        raw = row.get("event_time_utc")
        try:
            t = utc(datetime.fromisoformat(raw.replace("Z", "+00:00")) if isinstance(raw, str) else raw)
        except (TypeError, ValueError, AttributeError) as exc:
            raise ContractError("invalid poll timestamp") from exc
        if t.minute % 5 or t.second or t.microsecond or t < datetime.min.replace(tzinfo=timezone.utc)+step:
            raise ContractError("poll timestamp not on five-minute grid")
        group = groups.setdefault(key, {})
        # Multiple rows in one slot cannot establish separate instances; collapse presence.
        # Only explicitly closed/corrected input can remove the preliminary flag.
        group[t] = group.get(t, False) or status not in ("closed","corrected")
        unique_user_slots.add((key[0], t))
    sessions = []
    for key, times in sorted(groups.items()):
        current = None
        for t in sorted(times):
            if current and current["end"] == t-step:
                current["end"] = t
                current["minutes"] += 5
                current["preliminary"] |= times[t]
            else:
                current = dict(identity=key, start=t-step, end=t, minutes=5, preliminary=times[t])
                sessions.append(current)
    return dict(quality="estimated", rule="poll-presence-5m-v1", sessions=sessions,
                device_minutes=sum(s["minutes"] for s in sessions) if sessions else None,
                user_minutes=len(unique_user_slots)*5 if sessions else None)
