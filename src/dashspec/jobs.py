"""M23 pure fixture state machine; durable atomic SQL claim/effects remain mandatory."""
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from .core import ContractError,validate_source,validate_number
from .intervals import utc

@dataclass(frozen=True)
class RetryPolicy:
    max_attempts:int
    base_seconds:int
    cap_seconds:int
    def __post_init__(self):
        if any(type(x) is not int for x in (self.max_attempts,self.base_seconds,self.cap_seconds)) or not 1<=self.max_attempts<=100 or not 1<=self.base_seconds<=self.cap_seconds<=86400:
            raise ContractError("invalid retry policy")

@dataclass(frozen=True)
class Job:
    job_id:str
    kind:str
    scope:tuple[str,str]
    key:str
    policy:RetryPolicy
    created:datetime
    updated:datetime
    available:datetime
    status:str="queued"
    attempt:int=0
    fence:int=0
    worker:str|None=None
    lease_until:datetime|None=None
    cursor:str|None=None
    progress:float=0.0
    error_code:str|None=None
    cancellation_requested:bool=False
    effects:tuple[tuple[str,str,float],...]=()
    data_mode:str="fixture"

def _validate_job(j):
    """Reject inconsistent restored fixture state before claim or mutation."""
    if not isinstance(j,Job) or j.data_mode!="fixture":
        raise ContractError("fixture queue required")
    if not all(isinstance(x,str) and x for x in (j.job_id,j.kind,j.key)) or not isinstance(j.policy,RetryPolicy):
        raise ContractError("invalid job")
    if not isinstance(j.scope,tuple) or len(j.scope)!=2:
        raise ContractError("invalid job scope")
    validate_source(*j.scope,fixture=True,profile="test")
    if j.status not in ("queued","running","completed","failed","cancelled") or (
        type(j.attempt) is not int or type(j.fence) is not int or
        not 0<=j.attempt<=j.policy.max_attempts or j.fence!=j.attempt or
        type(j.cancellation_requested) is not bool
    ):
        raise ContractError("invalid restored job state")
    created,updated,available=map(utc,(j.created,j.updated,j.available))
    if created>updated or available<created:
        raise ContractError("invalid job timestamps")
    if j.status=="running":
        if j.attempt<1 or not isinstance(j.worker,str) or not j.worker or utc(j.lease_until)<=updated:
            raise ContractError("invalid running lease")
    elif j.worker is not None or j.lease_until is not None:
        raise ContractError("non-running job owns lease")
    if j.status=="queued" and (j.attempt>=j.policy.max_attempts or j.cancellation_requested):
        raise ContractError("ineligible queued job")
    validate_number(j.progress)
    if j.progress is None or not 0<=j.progress<=1 or not isinstance(j.effects,tuple):
        raise ContractError("invalid restored progress")
    seen=set()
    previous=0
    last_cursor=None
    for receipt in j.effects:
        if not isinstance(receipt,tuple) or len(receipt)!=3:
            raise ContractError("invalid checkpoint receipt")
        key,cursor,progress=receipt
        validate_number(progress)
        if not isinstance(key,str) or not key or key in seen or not isinstance(cursor,str) or not cursor or progress is None or not previous<=progress<=1:
            raise ContractError("invalid checkpoint receipt")
        seen.add(key)
        previous,last_cursor=progress,cursor
    if (j.progress,j.cursor)!=(previous,last_cursor) or (j.status=="completed" and j.progress!=1):
        raise ContractError("checkpoint state differs from receipts")

def _validate_queue(queue):
    try:
        jobs=tuple(queue)
    except TypeError as exc:
        raise ContractError("invalid fixture queue") from exc
    ids=set()
    identities=set()
    for j in jobs:
        _validate_job(j)
        identity=(j.scope,j.kind,j.key)
        if j.job_id in ids or identity in identities:
            raise ContractError("duplicate queue identity")
        ids.add(j.job_id)
        identities.add(identity)
    return jobs

def enqueue(queue, *, job_id,kind,source,channel,key,now,policy):
    now=utc(now);validate_source(source,channel,fixture=True,profile="test")
    if not all(isinstance(x,str) and x for x in (job_id,kind,key)) or not isinstance(policy,RetryPolicy):
        raise ContractError("invalid job")
    scope=(source,channel)
    queue=_validate_queue(queue)
    replay=None
    for j in queue:
        identity=(j.scope,j.kind,j.key)
        matches=identity==(scope,kind,key)
        if j.job_id==job_id and not matches: raise ContractError("job id collision")
        if matches:
            if j.policy!=policy: raise ContractError("idempotency conflict")
            replay=j
    if replay is not None: return queue,replay
    j=Job(job_id,kind,scope,key,policy,now,now,now)
    return (*queue,j),j

def _time(j,now):
    _validate_job(j)
    now=utc(now)
    if now<utc(j.updated): raise ContractError("invalid fixture or time regression")
    return now

def _owner(j,worker,fence,now):
    now=_time(j,now)
    if not isinstance(worker,str) or not worker or type(fence) is not int or fence<1 or j.status!="running" or j.worker!=worker or j.fence!=fence or j.lease_until is None or now>=utc(j.lease_until):
        raise ContractError("stale or expired lease")
    return now

def _retry(j,now,error):
    if j.cancellation_requested:
        return replace(j,status="cancelled",updated=now,worker=None,lease_until=None)
    if j.attempt>=j.policy.max_attempts:
        return replace(j,status="failed",updated=now,worker=None,lease_until=None,error_code=error)
    delay=min(j.policy.cap_seconds,j.policy.base_seconds*2**max(0,j.attempt-1))
    return replace(j,status="queued",available=now+timedelta(seconds=delay),updated=now,
                   worker=None,lease_until=None,error_code=error)

def recover(j,now):
    now=_time(j,now)
    if j.status=="running" and j.lease_until is not None and now>=utc(j.lease_until):
        return _retry(j,now,"lease_expired")
    return j

def claim(queue, *, worker,now,lease_seconds,scope_limit):
    now=utc(now)
    if not isinstance(worker,str) or not worker or type(lease_seconds) is not int or not 1<=lease_seconds<=86400 or type(scope_limit) is not int or scope_limit<1:
        raise ContractError("invalid claim parameters")
    jobs=[recover(j,now) for j in _validate_queue(queue)]
    active={}
    for j in jobs:
        if j.status=="running": active[j.scope]=active.get(j.scope,0)+1
    candidates=[j for j in jobs if j.status=="queued" and utc(j.available)<=now and active.get(j.scope,0)<scope_limit]
    if not candidates:return tuple(jobs),None
    original=min(candidates,key=lambda j:(utc(j.available),utc(j.created),j.job_id))
    j=replace(original,status="running",attempt=original.attempt+1,fence=original.fence+1,
              worker=worker,lease_until=now+timedelta(seconds=lease_seconds),updated=now,error_code=None)
    return tuple(j if x.job_id==j.job_id else x for x in jobs),j

def checkpoint(j, *,worker,fence,now,cursor,progress,effect_key):
    now=_owner(j,worker,fence,now);validate_number(progress)
    if j.cancellation_requested: raise ContractError("cancel requested")
    if not isinstance(effect_key,str) or not effect_key or not isinstance(cursor,str) or not cursor or progress is None or not 0<=progress<=1:
        raise ContractError("invalid checkpoint")
    for recorded_key,recorded_cursor,recorded_progress in j.effects:
        if effect_key==recorded_key:
            if (cursor,progress)!=(recorded_cursor,recorded_progress):
                raise ContractError("conflicting effect replay")
            return j
    if progress<j.progress: raise ContractError("checkpoint progress regression")
    return replace(j,cursor=cursor,progress=progress,effects=(*j.effects,(effect_key,cursor,progress)),updated=now)

def fail(j, *,worker,fence,now,error_code):
    now=_owner(j,worker,fence,now)
    if error_code not in ("timeout","unavailable","lease_expired","invalid_data","internal"):
        raise ContractError("controlled error code required")
    return _retry(j,now,error_code)

def cancel(j,now):
    now=_time(j,now)
    if j.status in ("completed","failed","cancelled"):return j
    return replace(j,status="cancelled" if j.status=="queued" else j.status,
                   cancellation_requested=True,updated=now)

def finish(j, *,worker,fence,now):
    now=_owner(j,worker,fence,now)
    if j.cancellation_requested:status="cancelled"
    elif j.progress==1:status="completed"
    else:raise ContractError("job not complete")
    return replace(j,status=status,worker=None,lease_until=None,updated=now)

def status_snapshot(j):
    """C-06 shape; omit internal lease and idempotent effect keys."""
    _validate_job(j)
    stamp=lambda x:utc(x).isoformat().replace("+00:00","Z")
    return {"job_id":j.job_id,"type":j.kind,"idempotency_key":j.key,"status":j.status,
            "attempt":j.attempt,"cursor":j.cursor,"progress":j.progress,"error_code":j.error_code,
            "created_at":stamp(j.created),"updated_at":stamp(j.updated),"cancellation_requested":j.cancellation_requested,
            "retry_policy":{"max_attempts":j.policy.max_attempts,"base_seconds":j.policy.base_seconds,"cap_seconds":j.policy.cap_seconds}}

def renew(j, *,worker,fence,now,lease_seconds):
    now=_owner(j,worker,fence,now)
    if j.cancellation_requested or type(lease_seconds) is not int or not 1<=lease_seconds<=86400:
        raise ContractError("invalid lease renewal")
    until=now+timedelta(seconds=lease_seconds)
    if until<=utc(j.lease_until): raise ContractError("lease renewal must extend deadline")
    return replace(j,updated=now,lease_until=until)

def schedule_slots(*,anchor,after,through,interval_seconds,limit):
    """Fixed UTC recurrence, bounded catch-up. No calendar/DST or live scheduler implied.
    Return stable slot timestamps strictly after the persisted watermark and <= through.
    Caller advances watermark only after atomically committing enqueue for returned slots.
    """
    anchor,after,through=utc(anchor),utc(after),utc(through)
    if after>through or type(interval_seconds) is not int or not 1<=interval_seconds<=86400 or type(limit) is not int or not 1<=limit<=10000:
        raise ContractError("invalid schedule bounds")
    step=timedelta(seconds=interval_seconds)
    index=max(0,(after-anchor)//step+1)
    result=[]
    for offset in range(limit):
        slot=anchor+(index+offset)*step
        if slot>through: break
        result.append(slot)
    return tuple(result)
