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
