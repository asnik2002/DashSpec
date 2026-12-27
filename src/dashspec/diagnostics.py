"""M24 source health evaluation; output is allowlisted, not a raw support dump."""
from .core import ContractError,validate_source
from .intervals import utc

def source_health(*,source,channel,now,last_success,last_event,backlog,error_category,max_lag_seconds):
    now=utc(now)
    validate_source(source,channel,fixture=True,profile="test")
    if error_category not in (None,"timeout","unavailable","permission","invalid_data","internal"):
        raise ContractError("controlled error category required")
    if backlog is not None and (type(backlog) is not int or backlog<0): raise ContractError("invalid backlog")
    if type(max_lag_seconds) is not int or max_lag_seconds<0: raise ContractError("invalid lag threshold")
    success=utc(last_success) if last_success is not None else None
    event=utc(last_event) if last_event is not None else None
    if any(x>now for x in (success,event) if x is not None): raise ContractError("future evidence")
    lag=(now-event).total_seconds() if event is not None else None
    if error_category in ("unavailable","permission"):status="unavailable"
    elif error_category is not None:status="degraded"
    elif success is None or lag is None:status="unknown"
    elif lag>max_lag_seconds or (now-success).total_seconds()>max_lag_seconds:status="degraded"
    else:status="healthy"
    stamp=lambda x:x.isoformat().replace("+00:00","Z")
    return {"component":"source","source_id":source,"channel_id":channel,"observed_at":stamp(now),
            "status":status,"lag_seconds":lag,"backlog":backlog,"last_success":stamp(success) if success else None,
            "error_category":error_category}


def fixture_source_health_history(attempts, *, now, max_lag_by_scope):
    """Reconstruct C-11 source snapshots from explicit synthetic completion receipts.

    A failed/partial attempt cannot move last_success or last_event; a complete
    empty read refreshes last_success but does not invent an event or zero lag.
    Settings are per channel. No SQL, endpoint, queue polling, or ACL implied.
    Attempt IDs are UUIDs for correlation only, never exposed in health output.
    """
    from uuid import UUID
    now=utc(now)
    if not isinstance(max_lag_by_scope,dict) or not max_lag_by_scope:
        raise ContractError("explicit channel health policies required")
    for scope,lag in max_lag_by_scope.items():
        if not isinstance(scope,tuple) or len(scope)!=2:
            raise ContractError("invalid health scope")
        validate_source(*scope,fixture=True,profile="test")
        if type(lag) is not int or lag<0:
            raise ContractError("invalid lag threshold")
    fields={"data_mode","attempt_id","source_id","channel_id","completed_at","complete",
            "last_event","backlog","error_category"}
    seen={}
    ordered={}
    try:
        iterator=iter(attempts)
    except TypeError as exc:
        raise ContractError("explicit completion receipts required") from exc
    for row in iterator:
        if not isinstance(row,dict) or set(row)!=fields or row.get("data_mode")!="fixture":
            raise ContractError("strict fixture completion receipt required")
        scope=(row["source_id"],row["channel_id"])
        validate_source(*scope,fixture=True,profile="test")
        if scope not in max_lag_by_scope:
            raise ContractError("receipt has no configured health policy")
        try:
            ident=str(UUID(row["attempt_id"]))
        except (TypeError,ValueError,AttributeError) as exc:
            raise ContractError("invalid attempt correlation ID") from exc
        completed=utc(row["completed_at"])
        event=utc(row["last_event"]) if row["last_event"] is not None else None
        complete,err,backlog=row["complete"],row["error_category"],row["backlog"]
        if type(complete) is not bool or (complete and err is not None) or (
            not complete and (err not in ("timeout","unavailable","permission","invalid_data","internal") or event is not None)
        ):
            raise ContractError("inconsistent source completion receipt")
        if event is not None and event>completed:
            raise ContractError("event after completion")
        if backlog is not None and (type(backlog) is not int or backlog<0):
            raise ContractError("invalid backlog")
        receipt=(scope,completed,complete,event,backlog,err)
        if ident in seen:
            if seen[ident]!=receipt:
                raise ContractError("conflicting attempt correlation ID")
            continue
        seen[ident]=receipt
        key=(scope,completed)
        if key in ordered:
            raise ContractError("ambiguous completion order for channel")
        ordered[key]=receipt

    state={scope:[None,None,None,None] for scope in max_lag_by_scope}
    for (scope,completed),(_,_,complete,event,backlog,err) in sorted(ordered.items()):
        if completed>now:
            continue
        current=state[scope]
        if complete:
            current[0]=completed
            if event is not None and (current[1] is None or event>current[1]):
                current[1]=event
        current[2:]=backlog,err
    return tuple(source_health(source=scope[0],channel=scope[1],now=now,
                              last_success=values[0],last_event=values[1],backlog=values[2],
                              error_category=values[3],max_lag_seconds=max_lag_by_scope[scope])
                 for scope,values in sorted(state.items()))
