"""M10 decision algorithms on synthetic snapshots; no persistence or ACL bypass."""
from datetime import date, datetime, time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from copy import deepcopy
from .core import ContractError, validate_source, validate_number
from .intervals import utc

def _ratio(x):
    validate_number(x)
    if x is not None and not 0<=x<=1: raise ContractError("coverage outside 0..1")
    return x

def day_revision(history, *, source, channel, day, timezone_name, as_of,
                 close_after, coverage, verified, has_problem, evidence_ref):
    """Append immutable day decision; late changes require verified closure again."""
    validate_source(source,channel,fixture=True,profile="test")
    as_of=utc(as_of)
    if not isinstance(timezone_name,str) or not timezone_name:
        raise ContractError("invalid business-day timezone")
    try:
        zone=ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError) as e:
        raise ContractError("invalid business-day timezone") from e
    local=as_of.astimezone(zone)
    if type(day) is not date or not isinstance(close_after,time) or close_after.tzinfo is not None:
        raise ContractError("invalid business-day policy")
    if type(verified) is not bool or type(has_problem) is not bool or not isinstance(evidence_ref,str) or not evidence_ref.strip():
        raise ContractError("explicit evidence and verification required")
    _ratio(coverage)
    scope=(source,channel,day,timezone_name)
    history=list(history)
    previous=None
    seen_closed=False
    for index,row in enumerate(history,1):
        if not isinstance(row,dict) or row.get("scope")!=scope:
            raise ContractError("mixed day histories")
        if type(row.get("revision")) is not int or row["revision"]!=index:
            raise ContractError("invalid day revision sequence")
        stamp=utc(row.get("as_of"))
        state=row.get("state")
        if previous is not None and stamp<=previous:
            raise ContractError("nonmonotonic day history")
        if state not in ("provisional","incomplete","awaiting_close","closed","corrected"):
            raise ContractError("unknown day state")
        evidence=row.get("evidence_ref")
        if not isinstance(evidence,str) or not evidence.strip() or "coverage" not in row:
            raise ContractError("day history requires evidence and coverage")
        _ratio(row["coverage"])
        historical_day=stamp.astimezone(zone).date()
        if historical_day<day or (state=="provisional")!=(historical_day==day):
            raise ContractError("invalid historical day maturity")
        if state in ("closed","corrected"):
            if utc(row.get("closed_at"))!=stamp or row["coverage"]!=1 or (state=="closed" and seen_closed):
                raise ContractError("invalid historical closure")
            if state=="corrected" and not seen_closed:
                raise ContractError("correction before first closure")
            seen_closed=True
        elif row.get("closed_at") is not None:
            raise ContractError("closure on unclosed day")
        previous=stamp
    last=history[-1] if history else None
    if last and as_of<utc(last["as_of"]): raise ContractError("as-of cannot move backwards")
    if day>local.date(): raise ContractError("future business day")
    closed_before=any(x["state"] in ("closed","corrected") for x in history)
    # Previous day may close after a configured local clock time; earlier days
    # still require evidence, irrespective of the clock.
    ready=day<local.date() and ((local.date()-day).days>1 or local.time()>=close_after)
    if day==local.date(): state="provisional"
    elif has_problem or (verified and ready and coverage!=1): state="incomplete"
    elif not (ready and verified and coverage==1): state="awaiting_close"
    else:
        state="corrected" if closed_before and (last["evidence_ref"]!=evidence_ref or last["state"] not in ("closed","corrected")) else (last["state"] if closed_before else "closed")
    if last and (last["state"],last["coverage"],last["evidence_ref"])==(state,coverage,evidence_ref):
        return deepcopy(history)
    if last and as_of==utc(last["as_of"]): raise ContractError("conflicting revision at same as-of")
    return [*deepcopy(history),{"scope":scope,"revision":len(history)+1,"state":state,"coverage":coverage,
                      "as_of":as_of,"evidence_ref":evidence_ref,
                      "closed_at":as_of if state in ("closed","corrected") else None,
                      "invalidate":bool(last and (last["state"],last["coverage"],last["evidence_ref"])!=(state,coverage,evidence_ref))}]

def resolve(profile, observations, *, as_of, target):
    """Explicit product/metric/scope/version/unit/semantics/period match. No implicit sums.
    Observations must be already mapped, single revision per source and exact target.
    """
    as_of=utc(as_of)
    mode=profile["mode"]
    if mode not in ("strict","preferred-fallback","compare"): raise ContractError("unknown policy mode")
    order=[tuple(x) for x in profile["order"]]
    if not order or len(set(order))!=len(order): raise ContractError("invalid priority")
    for pair in order: validate_source(*pair,fixture=True,profile="test")
    if type(profile["revision"]) is not int or profile["revision"]<1: raise ContractError("profile version required")
    lag=profile["max_lag_seconds"]; minimum=_ratio(profile["min_coverage"])
    if type(lag) is not int or lag<0 or minimum is None: raise ContractError("invalid quality thresholds")
    fields=("product","metric","scope","unit","semantics","definition_version","period")
    if any(not target.get(k) for k in fields): raise ContractError("explicit comparable target required")
    reference=utc(target["freshness_at"])
    if reference>as_of: raise ContractError("freshness reference after as-of")
    if any(profile.get(k)!=target[k] for k in ("product","metric","scope")): raise ContractError("profile scope mismatch")
    by={}
    for row in observations:
        if row.get("data_mode")!="fixture": raise ContractError("fixture required")
        pair=(row["source_id"],row["channel_id"])
        validate_source(*pair,fixture=True,profile="test")
        if pair not in order: continue
        if pair in by: raise ContractError("select explicit as-of observation revisions first")
        if not row.get("evidence_ref"): raise ContractError("provenance required")
        validate_number(row["value"]); _ratio(row["coverage"])
        by[pair]=row
    series=[]
    for pair in order:
        row=by.get(pair); reason="missing"
        if row is not None:
            received=utc(row["received_at"]); observed=utc(row["observed_at"])
            if received>as_of or observed>received: reason="not_available_as_of"
            elif any(row.get(k)!=target[k] for k in fields): reason="incompatible"
            elif row["value"] is None: reason="unknown"
            elif row.get("quality")!="confirmed": reason="unconfirmed"
            elif abs((reference-observed).total_seconds())>lag: reason="stale"
            elif row["coverage"] is None or row["coverage"]<=0 or row["coverage"]<minimum: reason="insufficient_coverage"
            else: reason="eligible"
        visible=deepcopy(row) if reason!="not_available_as_of" else None
        series.append({"source":pair,"reason":reason,"observation":visible})
    chosen=None
    candidates=series[:1] if mode=="strict" else series
    if mode!="compare":
        chosen=next((r for r in candidates if r["reason"]=="eligible"),None)
    # Deltas require equal, positive known coverage as well as eligibility.
    # Unequal coverage observations remain visible as separate series.
    deltas=[]
    first=series[0]
    if first["reason"]=="eligible":
        base=first["observation"]["value"]
        for item in series[1:]:
            if item["reason"]=="eligible" and item["observation"]["coverage"]==first["observation"]["coverage"]:
                d=item["observation"]["value"]-base
                validate_number(d)
                # Divide before multiplying to avoid an artificial overflow of
                # the numerator when the actual relative percentage is finite.
                relative=(d/base)*100 if base!=0 else None
                validate_number(relative)
                deltas.append({"source":item["source"],"delta":d,"absolute":abs(d),
                               "relative_percent":relative})
    return {"profile_revision":profile["revision"],"mode":mode,"series":series,"deltas":deltas,
            "selected":chosen,"value":chosen["observation"]["value"] if chosen else None,
            "reason":("primary" if chosen is first else "fallback:"+first["reason"]) if chosen else
                      ("comparison_only" if mode=="compare" else "no_eligible_source")}

# M10 integration slice: use the same resolver; do not create a competing metric engine.
_REVISION_FIELDS=("data_mode","organization_id","department_id","product","metric","scope",
                  "unit","semantics","definition_version","period","source_id","channel_id",
                  "value","coverage","quality","observed_at","received_at","evidence_ref",
                  "revision","mapping_version","day_status")

def resolve_scoped_revisions(principal, profile, observations, *, as_of, target, organization, department):
    """Reference integration for already-mapped fixtures, not an API or SQL repository.

    Exactly one requested organization, department, product, scope and period.
    Apply C-08 row/field grants *before* selecting visible revisions or comparing.
    Inputs must be a single metric candidate per channel for that requested window;
    a different metric is retained as incompatible, never treated as like-for-like.
    """
    from .access import authorized_rows, require_scoped_grants
    as_of=utc(as_of)
    if not isinstance(organization,str) or not organization or not isinstance(department,str) or not department:
        raise ContractError("explicit organization and department required")
    filters={"organization_id":organization,"department_id":department,
             "product":target.get("product"),"scope":target.get("scope"),"period":target.get("period")}
    if any(not isinstance(v,str) or not v for v in filters.values()):
        raise ContractError("explicit scoped target required")
    require_scoped_grants(principal,action="compare",fields=_REVISION_FIELDS,filters=filters,
                          organization=organization,department=department)
    rows=authorized_rows(principal, observations, action="compare", fields=_REVISION_FIELDS, filters=filters)
    visible={}
    for row in rows:
        received,observed=utc(row["received_at"]),utc(row["observed_at"])
        if received>as_of:continue
        validate_source(row["source_id"],row["channel_id"],fixture=True,profile="test")
        if observed>received or type(row["revision"]) is not int or row["revision"]<1:
            raise ContractError("invalid observation revision")
        if not isinstance(row["mapping_version"],str) or not row["mapping_version"] or row["day_status"] not in (
            "provisional","awaiting_close","closed","corrected","incomplete"):
            raise ContractError("mapping version and day maturity required")
        key=(row["source_id"],row["channel_id"])
        if key not in [tuple(p) for p in profile["order"]]:continue
        # datetime equality/order within the same ZoneInfo ignores fold.
        # Canonicalize both instants before deduplication and revision ordering.
        row=dict(row,received_at=received,observed_at=observed)
        revisions=visible.setdefault(key,{})
        previous=revisions.get(row["revision"])
        if previous is not None and previous!=row:raise ContractError("conflicting observation revision")
        revisions[row["revision"]]=row
    selected=[]
    for revisions in visible.values():
        history=[revisions[n] for n in sorted(revisions)]
        for a,b in zip(history,history[1:]):
            if a["received_at"]>=b["received_at"]:
                raise ContractError("nonmonotonic observation history")
        # A channel cannot silently switch metric semantics inside one revision stream.
        if len({(r["metric"],r["unit"],r["semantics"],r["definition_version"]) for r in history})!=1:
            raise ContractError("mixed metric revision stream")
        selected.append(history[-1])
    return resolve(profile,selected,as_of=as_of,target=target)
