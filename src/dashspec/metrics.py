"""M12 offline metric formula candidates; versions are not frozen or deployed."""
from math import ceil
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
    numerator=denominator=0.0
    for i,(a,b,u,c) in enumerate(known):
        if i and a<known[i-1][1]: raise ContractError("overlapping capacity intervals")
        if (i and a!=known[i-1][1]) or u is None or c is None or c==0:
            unknown=True
        else:
            duration=(b-a).total_seconds()
            numerator+=u*duration;denominator+=c*duration
    return {"definition_version":FORMULA_VERSION,
            "value":100*numerator/denominator if denominator and not unknown else None,
            "unit":"percent","quality":"confirmed" if denominator and not unknown else "unknown"}
