"""M12 fixture-only incremental projection of explicitly selected POLL revisions.

One instance for a caller-authorized fixed scope/filter/version. No identity
resolution, deletion inference, API authorization or SQL storage. Optional
fixture maturity decisions use M10, never infer closure from presence.
UTC day partitions are an internal index, not corporate business-day policy.
"""
from bisect import bisect_right
from collections import OrderedDict
from copy import deepcopy
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from .quality import day_revision
from .core import ContractError
from .intervals import estimate_poll_presence, utc

STEP=timedelta(minutes=5)

def _stamp(value):
    try:
        return utc(datetime.fromisoformat(value.replace("Z","+00:00")) if isinstance(value,str) else value)
    except (TypeError,ValueError,AttributeError,OverflowError) as e:
        raise ContractError("invalid fixture timestamp") from e

def _slot_end(value):
    t=_stamp(value)
    if t.minute%5 or t.second or t.microsecond:
        raise ContractError("five-minute UTC grid required")
    if t<datetime.min.replace(tzinfo=t.tzinfo)+STEP:
        raise ContractError("timestamp too early for preceding slot")
    return t

def _text(v):
    return isinstance(v,str) and bool(v.strip())

def _validate(row,as_of):
    if not isinstance(row,dict) or row.get("data_mode")!="fixture" or (row.get("source_id"),row.get("channel_id"))!=("SRC-POLL","POLL"):
        raise ContractError("selected POLL fixture required")
    if not _text(row.get("event_key")) or type(row.get("revision")) is not int or row["revision"]<1:
        raise ContractError("explicit selected event revision required")
    if row.get("key_kind") not in ("source_record","provisional"):
        raise ContractError("unsupported POLL identity")
    if row["key_kind"]=="source_record" and not _text(row.get("source_record_id")):
        raise ContractError("stable source record identity required")
    if row["key_kind"]=="provisional" and row.get("source_record_id") is not None:
        raise ContractError("unexpected source record identity")
    if row.get("day_status") not in ("provisional","awaiting_close","closed","corrected","incomplete"):
        raise ContractError("explicit day status required")
    n=row.get("normalized")
    if not isinstance(n,dict) or not all(_text(n.get(k)) for k in ("user_name","computer_name","executable_name")):
        raise ContractError("explicit POLL identity required")
    end=_slot_end(row.get("event_time_utc"))
    received=_stamp(row.get("received_at_utc"))
    if end>received or received>as_of:
        raise ContractError("revision not available as of publication")
    value=deepcopy(row)
    value["event_time_utc"]=end
    value["received_at_utc"]=received
    return value

def _partition(row):
    # Presence is estimated over the preceding slot. A midnight endpoint
    # contributes to the previous UTC day, not the following day.
    return (row["event_time_utc"]-STEP).date()

def _identity(row):
    n=row["normalized"]
    return row["event_time_utc"],n["user_name"],n["computer_name"],n["executable_name"]

class PollAggregateCache:
    def __init__(self,*,scope_id,filter_version,max_window_days,max_cache_entries,
                 timezone_name=None,close_after=None):
        if not _text(scope_id) or not _text(filter_version):
            raise ContractError("explicit fixture scope and filter version required")
        if type(max_window_days) is not int or not 1<=max_window_days<=3660 or type(max_cache_entries) is not int or not 1<=max_cache_entries<=10000:
            raise ContractError("explicit bounded fixture cache settings required")
        if (timezone_name is None)!=(close_after is None):
            raise ContractError("explicit maturity timezone and close policy required")
        self._zone=None
        if timezone_name is not None:
            if not _text(timezone_name) or not isinstance(close_after,time) or close_after.tzinfo is not None:
                raise ContractError("invalid maturity policy")
            try: self._zone=ZoneInfo(timezone_name)
            except (ZoneInfoNotFoundError,ValueError) as e: raise ContractError("invalid maturity timezone") from e
        self._timezone_name=timezone_name
        self._close_after=close_after
        self._maturity={}
        self._invalidated_proofs={}
        self._scope=(scope_id,filter_version)
        self._max_window_days=max_window_days
        self._max_cache_entries=max_cache_entries
        self._current={}
        self._days={}   # date -> ordered (publication as_of, selected rows)
        self._cache=OrderedDict()
        self._as_of=None
        self._calculations=0

    @property
    def calculations(self):
        return self._calculations

    def publish(self,changes,*,as_of,maturity=()):
        """Atomically publish explicitly selected row revisions, not raw source alternatives.

        A retry is a no-op only for identical current revision. An old or
        conflicting selection is rejected; no chronological inference by hash.
        Return affected data partitions. Independent M10 decisions participate
        in the same publication and cache lineage; only changed scopes copied.
        """
        as_of=_stamp(as_of)
        if self._as_of is not None and as_of<self._as_of:
            raise ContractError("publication as-of regression")
        proposed={}
        for row in changes:
            row=_validate(row,as_of)
            key=row["event_key"]
            if key in proposed and proposed[key]!=row:
                raise ContractError("one selected revision per event and publication")
            proposed[key]=row
        updates={}
        for key,row in proposed.items():
            old=self._current.get(key)
            if old is not None:
                if row["revision"]<old["revision"]:
                    raise ContractError("selected revision regression")
                if row["revision"]==old["revision"]:
                    if row!=old: raise ContractError("conflicting selected revision")
                    continue
                if row["received_at_utc"]<old["received_at_utc"]:
                    raise ContractError("revision receive-time regression")
                if (row["key_kind"],row.get("source_record_id"))!=(old["key_kind"],old.get("source_record_id")):
                    raise ContractError("selected event identity changed")
                if row["key_kind"]=="provisional" and _identity(row)!=_identity(old):
                    raise ContractError("provisional key cannot establish relocated identity")
            updates[key]=row
        staged_maturity,invalidated=self._stage_maturity(updates,maturity,as_of)
        if (updates or staged_maturity) and self._as_of is not None and as_of==self._as_of:
            raise ContractError("conflicting publication at same as-of")
        staged={}
        def bucket(day):
            if day not in staged:
                previous=self._days.get(day)
                staged[day]=dict(previous[-1][1]) if previous else {}
            return staged[day]
        for key,row in updates.items():
            old=self._current.get(key)
            if old is not None:
                bucket(_partition(old)).pop(key)
            bucket(_partition(row))[key]=row
        for day,rows in staged.items():
            self._days.setdefault(day,[]).append((as_of,rows))
        self._current.update(updates)
        self._maturity.update(staged_maturity)
        self._invalidated_proofs.update(invalidated)
        self._as_of=as_of
        return tuple(sorted(staged))

    def _business_day(self,t):
        return t.astimezone(self._zone).date()

    def _stage_maturity(self,updates,decisions,as_of):
        try: decisions=list(decisions)
        except TypeError as e: raise ContractError("explicit fixture decision iterable required") from e
        if self._zone is None:
            if decisions: raise ContractError("maturity policy not configured")
            return {},{}
        impacted=set()
        for key,row in updates.items():
            impacted.add(self._business_day(row["event_time_utc"]))
            if key in self._current:
                impacted.add(self._business_day(self._current[key]["event_time_utc"]))
        explicit={}
        for d in decisions:
            if not isinstance(d,dict) or set(d)!={"day","coverage","verified","has_problem","evidence_ref"} or type(d["day"]) is not date:
                raise ContractError("explicit fixture day decision required")
            day=d["day"]
            if day in explicit and explicit[day]!=d:
                raise ContractError("one maturity decision per business day")
            explicit[day]=d
        staged={}
        invalidated={}
        for day in impacted|explicit.keys():
            history=self._maturity.get(day,[])
            last=history[-1] if history else None
            stale=self._invalidated_proofs.get(day,frozenset())
            if day in impacted:
                stale=stale.union(r["evidence_ref"] for r in history)
                if stale: invalidated[day]=stale
            if day in explicit:
                d=explicit[day]
                ref=d["evidence_ref"]
                if not _text(ref) or ref.startswith("fixture-invalidation:"):
                    raise ContractError("explicit maturity evidence required")
                # A previously used proof cannot reclose a changed dataset;
                # it remains available only for the historical as-of.
                if d["verified"] is True and ref in stale:
                    raise ContractError("changed data requires fresh maturity evidence")
            elif last is not None:
                # Changed selected input invalidates prior coverage; no proof
                # of completeness or fresh closure is created by this event.
                d=dict(day=day,coverage=None,verified=False,has_problem=False,
                       evidence_ref="fixture-invalidation:"+as_of.isoformat())
            else:
                continue
            result=day_revision(history,source="SRC-POLL",channel="POLL",
                        timezone_name=self._timezone_name,close_after=self._close_after,
                        as_of=as_of,**d)
            if result!=history: staged[day]=result
        return staged,invalidated

    def _maturity_view(self,start,end,as_of):
        if self._zone is None: return ()
        # Source maturity follows observation endpoints, not the UTC index
        # nor the start of an estimated slot. Midnight endpoints may depend
        # on the next business day, including days with no rows in the window.
        day=self._business_day(start+STEP)
        last=self._business_day(end)
        today=self._business_day(as_of)
        result=[]
        while day<=last:
            history=self._maturity.get(day,[])
            i=bisect_right(history,as_of,key=lambda row:row["as_of"])-1
            if i<0:
                result.append(dict(day=day,state="provisional" if day==today else "unknown",
                                   revision=None,coverage=None,evidence_ref=None,as_of=None,closed_at=None))
            else:
                record=history[i]
                state=record["state"]
                if state=="provisional" and day<today: state="awaiting_close"
                result.append(dict(day=day,state=state,**{k:record[k] for k in ("revision","coverage","evidence_ref","as_of","closed_at")}))
            if day==last: break
            day+=timedelta(days=1)
        return tuple(result)

    def query(self,start,end,*,as_of,require_closed=False):
        """Return a historical fixture estimate for a grid-aligned half-open window.

        Cache keys depend on only intersecting UTC partition publications.
        No row mutation, no unknown-to-zero, no addition of daily session counts.
        Whole-window estimate merges across days using the existing formula.
        A later correction cannot change historical results. Closed-only
        callers must select a fully closed window; never silently truncate.
        """
        start,end,as_of=_slot_end(start),_slot_end(end),_stamp(as_of)
        if start>=end or end>as_of or self._as_of is None or as_of>self._as_of:
            raise ContractError("estimate requires a published as-of horizon")
        first,last=start.date(),(end-STEP).date()
        if (last-first).days+1>self._max_window_days:
            raise ContractError("estimate window exceeds configured cache bound")
        partitions=[]
        day=first
        while day<=last:
            versions=self._days.get(day,[])
            i=bisect_right(versions,as_of,key=lambda item:item[0])-1
            if i>=0:
                partitions.append((day,versions[i]))
            if day==last: break
            day+=timedelta(days=1)
        lineage=tuple((day,version[0]) for day,version in partitions)
        maturity=self._maturity_view(start,end,as_of)
        if type(require_closed) is not bool:
            raise ContractError("explicit closed-only flag required")
        confirmed=bool(maturity) and all(d["state"] in ("closed","corrected") for d in maturity)
        if require_closed and not confirmed:
            raise ContractError("requested window not fully closed")
        maturity_key=tuple((d['day'],d['revision'],d['state']) for d in maturity)
        key=(start,end,lineage,maturity_key)
        if key not in self._cache:
            selected=[r for _,(_,rows) in partitions for r in rows.values()
                      if start<r["event_time_utc"]<=end]
            if self._zone is not None:
                by_day={d["day"]:d["state"] for d in maturity}
                # Overlay decision only for the estimate's preliminary flag.
                # Raw source revisions and their initial labels are untouched.
                selected=[dict(r,day_status="closed" if by_day.get(self._business_day(r["event_time_utc"])) in ("closed","corrected") else "provisional") for r in selected]
                statuses=tuple(sorted({d["state"] for d in maturity}))
            else:
                statuses=tuple(sorted({r["day_status"] for r in selected}))
            estimate=estimate_poll_presence(selected)
            self._cache[key]={"estimate":estimate,"day_statuses":statuses,"partition_lineage":lineage,
                             "maturity_lineage":maturity,
                             "maturity_confirmed":confirmed}
            self._calculations+=1
            if len(self._cache)>self._max_cache_entries:
                self._cache.popitem(last=False)
        self._cache.move_to_end(key)
        return {"data_mode":"fixture","scope":self._scope,"start":start,"end":end,
                "as_of":as_of,**deepcopy(self._cache[key])}
