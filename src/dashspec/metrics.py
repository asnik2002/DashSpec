"""M12 offline metric formula candidates; versions are not frozen or deployed."""
from math import ceil
from decimal import Context, Decimal, localcontext
from .core import ContractError, validate_number
from .intervals import summarize_intervals, utc

FORMULA_VERSION = "fixture-1"

def interval_metrics(intervals, start, end, *, complete_coverage):
    """Maintain single formula path for runtime, union, average and peak concurrency."""
    raw=summarize_intervals(intervals,start,end,complete_coverage=complete_coverage)
    duration=(utc(end)-utc(start)).total_seconds()
    values={"runtime_seconds":raw["process_seconds"],"union_seconds":raw["union_seconds"],
            "peak_concurrency":raw["peak"],
            "average_concurrency":raw["process_seconds"]/duration if complete_coverage else None}
    return {"definition_version":FORMULA_VERSION,"quality":raw["quality"],"values":values}

def sample_percentiles(samples, *, complete_coverage):
    """Nearest rank candidate, unweighted sample values only, no missing-value imputation."""
    if type(complete_coverage) is not bool: raise ContractError("coverage required")
    values=list(samples)
    for v in values: validate_number(v)
    known=sorted(v for v in values if v is not None)
    sufficient=complete_coverage and len(known)==len(values) and bool(known)
    return {"definition_version":FORMULA_VERSION,"method":"nearest-rank-sample",
            "sample_count":len(values),"known_count":len(known),
            "values":{f"p{p}":known[ceil(p*len(known)/100)-1] if sufficient else None for p in (50,90,95,99)}}

def utilization(intervals):
    """Known capacity and consumption over non-overlapping explicit intervals.
    No ratio on partial coverage or unknown/zero capacity. Counts can exceed capacity.
    """
    known=[]; unknown=False
    for row in intervals:
        if row.get("data_mode")!="fixture": raise ContractError("fixture required")
        a,b=utc(row["start"]),utc(row["end"])
        u,c=row["used"],row["capacity"]
        if a>=b: raise ContractError("invalid interval")
        for v in (u,c):
            validate_number(v)
            if v is not None and v<0: raise ContractError("negative capacity or count")
        known.append((a,b,u,c))
    known.sort(key=lambda r:r[0])
    # Keep finite inputs finite through the time integral (float products
    # can overflow or underflow even when the final ratio is representable).
    # Decimal is local fixture arithmetic, not a SQL precision decision.
    with localcontext(Context(prec=50)):
        numerator=denominator=Decimal(0)
        for i,(a,b,u,c) in enumerate(known):
            if i and a<known[i-1][1]: raise ContractError("overlapping capacity intervals")
            if (i and a!=known[i-1][1]) or u is None or c is None or c==0:
                unknown=True
            else:
                delta=b-a
                duration=Decimal(delta.days*86400+delta.seconds)+Decimal(delta.microseconds)/1000000
                numerator+=Decimal(u)*duration
                denominator+=Decimal(c)*duration
        exact=100*numerator/denominator if denominator and not unknown else None
        value=float(exact) if exact is not None else None
        validate_number(value)
        if exact is not None and exact>0 and value==0:
            raise ContractError("nonzero utilization below numeric range")
    return {"definition_version":FORMULA_VERSION,
            "value":value,"unit":"percent","quality":"confirmed" if value is not None else "unknown"}

def license_window(intervals,start,end,*,pool_key,source,channel,unit):
    """Explicit single-pool, single-license-source intervals; unknown if gap or absent.
    No projected session counts. Saturation means used >= positive capacity.
    """
    from .core import validate_source
    validate_source(source,channel,fixture=True,profile="test")
    if (source,channel) not in (("SRC-GUARD","GUARD"),("SRC-SESS","SESS-FLEX")) or unit!="concurrent_seat":
        raise ContractError("license utilization requires compatible concurrent seat observations")
    start,end=utc(start),utc(end)
    if start>=end or not isinstance(pool_key,str) or not pool_key.strip():raise ContractError("invalid license window")
    selected=[];evidence=[]
    for r in intervals:
        if r.get("data_mode")!="fixture" or (r.get("source"),r.get("channel"),r.get("unit"),r.get("pool_key"))!=(source,channel,unit,pool_key):
            raise ContractError("mixed source/pool/unit or nonfixture")
        a,b=utc(r["start"]),utc(r["end"])
        if a>=b:raise ContractError("invalid license interval")
        for v in (r["used"],r["capacity"]):
            validate_number(v)
            if v is not None and v<0:raise ContractError("negative seat count")
        if not r.get("evidence_ref"):raise ContractError("missing provenance")
        a,b=max(a,start),min(b,end)
        if a<b:
            selected.append(dict(r,start=a,end=b));evidence.append(r["evidence_ref"])
    selected.sort(key=lambda r:r["start"])
    last=start;complete=True;saturated=0.0
    for r in selected:
        if r["start"]<last:raise ContractError("overlap requires reconciliation")
        if r["start"]!=last or r["used"] is None or r["capacity"] is None or r["capacity"]<=0:complete=False
        elif r["used"]>=r["capacity"]:saturated+=(r["end"]-r["start"]).total_seconds()
        last=r["end"]
    complete=complete and last==end
    ratio=utilization(selected)["value"] if complete else None
    return {"definition_version":FORMULA_VERSION,"pool_key":pool_key,"source":(source,channel),
            "utilization_percent":ratio,"saturated_seconds":saturated if complete else None,
            "quality":"confirmed" if complete else "unknown","evidence":tuple(sorted(set(evidence)))}

def denial_counts(events, *,pool_key,source,channel,start,end,coverage_complete):
    """Count explicitly observed license denials only; no inferred refusal from saturation."""
    from .core import validate_source
    validate_source(source,channel,fixture=True,profile="test")
    if (source,channel) not in (("SRC-GUARD","GUARD"),("SRC-SESS","SESS-FLEX")) or type(coverage_complete) is not bool:
        raise ContractError("license source and coverage required")
    start,end=utc(start),utc(end)
    if start>=end or not isinstance(pool_key,str) or not pool_key.strip():raise ContractError("invalid report period or pool")
    seen={}
    for e in events:
        if e.get("data_mode")!="fixture" or (e.get("source"),e.get("channel"),e.get("pool_key"))!=(source,channel,pool_key) or e.get("event_type")!="denial":
            raise ContractError("explicit single-scope denial fixture required")
        when=utc(e["event_at"]); identity=e.get("event_id");reason=e.get("reason")
        if not isinstance(identity,str) or not identity or (reason is not None and not isinstance(reason,str)):
            raise ContractError("explicit denial identity required")
        value=(when,reason)
        if identity in seen and seen[identity]!=value:raise ContractError("conflicting denial event")
        seen[identity]=value
    seen={k:v for k,v in seen.items() if start<=v[0]<end}
    return {"observed_count":len(seen),"confirmed_total":len(seen) if coverage_complete else None,
            "quality":"confirmed" if coverage_complete else "lower_bound","unknown_reason_count":sum(r is None for _,r in seen.values())}
