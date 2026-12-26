"""M10 decision algorithms on synthetic snapshots; no persistence or ACL bypass."""
from datetime import date, datetime, time
from zoneinfo import ZoneInfo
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
    local=as_of.astimezone(ZoneInfo(timezone_name))
    if type(day) is not date or not isinstance(close_after,time) or close_after.tzinfo is not None:
        raise ContractError("invalid business-day policy")
    if type(verified) is not bool or type(has_problem) is not bool or not evidence_ref:
        raise ContractError("explicit evidence and verification required")
    _ratio(coverage)
    scope=(source,channel,day,timezone_name)
    if any(row["scope"]!=scope for row in history): raise ContractError("mixed day histories")
    last=history[-1] if history else None
    if last and as_of<last["as_of"]: raise ContractError("as-of cannot move backwards")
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
        return list(history)
    if last and as_of==last["as_of"]: raise ContractError("conflicting revision at same as-of")
    return [*history,{"scope":scope,"revision":len(history)+1,"state":state,"coverage":coverage,
                      "as_of":as_of,"evidence_ref":evidence_ref,
                      "closed_at":as_of if state in ("closed","corrected") else None,
                      "invalidate":bool(last and last["evidence_ref"]!=evidence_ref)}]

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
            elif row["coverage"] is None or row["coverage"]<minimum: reason="insufficient_coverage"
            else: reason="eligible"
        visible=deepcopy(row) if reason!="not_available_as_of" else None
        series.append({"source":pair,"reason":reason,"observation":visible})
    chosen=None
    candidates=series[:1] if mode=="strict" else series
    if mode!="compare":
        chosen=next((r for r in candidates if r["reason"]=="eligible"),None)
    # All deltas are relative to primary, only comparable eligible observations.
    deltas=[]
    first=series[0]
    if first["reason"]=="eligible":
        base=first["observation"]["value"]
        for item in series[1:]:
            if item["reason"]=="eligible":
                d=item["observation"]["value"]-base
                deltas.append({"source":item["source"],"delta":d,"absolute":abs(d),
                               "relative_percent":100*d/base if base!=0 else None})
    return {"profile_revision":profile["revision"],"mode":mode,"series":series,"deltas":deltas,
            "selected":chosen,"value":chosen["observation"]["value"] if chosen else None,
            "reason":("primary" if chosen is first else "fallback:"+first["reason"]) if chosen else
                      ("comparison_only" if mode=="compare" else "no_eligible_source")}
