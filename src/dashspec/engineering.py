"""M15 fixture report preparation; only confirmed intervals, exact version/module scope."""
from .core import ContractError,validate_source
from .intervals import utc
from .metrics import interval_metrics

def engineering_intervals(rows, *, organization,source,channel,start,end,complete_coverage):
    """Clipped Gantt rows and per-version metrics; identity and provenance mandatory.
    Missing modules remain separate unknown dimensions. No cross-source summation.
    """
    validate_source(source,channel,fixture=True,profile="test")
    start,end=utc(start),utc(end)
    if start>=end or type(complete_coverage) is not bool:raise ContractError("invalid report period")
    selected={};groups={}
    for r in rows:
        if r.get("data_mode")!="fixture" or r.get("kind")!="confirmed_interval":raise ContractError("explicit fixture intervals required")
        validate_source(r["source"],r["channel"],fixture=True,profile="test")
        if (r.get("organization"),r["source"],r["channel"])!=(organization,source,channel):continue
        if not all(isinstance(r.get(k),str) and r[k] for k in ("product","version","interval_id","evidence_ref")):
            raise ContractError("explicit product/version/interval/provenance required")
        if r.get("module") is not None and (not isinstance(r["module"],str) or not r["module"]):raise ContractError("invalid module")
        a,b=utc(r["start"]),utc(r["end"])
        if a>=b:raise ContractError("invalid interval")
        key=r["interval_id"]
        if key in selected:
            if selected[key]!=r:raise ContractError("resolve interval revisions before reporting")
            continue
        selected[key]=r
        a,b=max(a,start),min(b,end)
        if a<b:groups.setdefault((r["product"],r["version"],r.get("module")),[]).append(dict(r,start=a,end=b))
    result=[]
    for key,items in sorted(groups.items(),key=lambda item:(item[0][0],item[0][1],item[0][2] or "")):
        # Completeness here is explicitly asserted for this requested scope by caller.
        m=interval_metrics(items,start,end,complete_coverage=complete_coverage)
        result.append({"product":key[0],"version":key[1],"module":key[2],"metrics":m,
                       "gantt":tuple({"interval_id":r["interval_id"],"start":r["start"],"end":r["end"],"evidence_ref":r["evidence_ref"]} for r in sorted(items,key=lambda x:(x["start"],x["interval_id"])))})
    return result
