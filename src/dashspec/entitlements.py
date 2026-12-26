"""M08 fixture contractual capacity ledger reference; does not change license rights."""
from dataclasses import dataclass
from datetime import datetime
from .core import ContractError,validate_number
from .intervals import utc

MODELS={"floating","named","node_locked","subscription","perpetual","token","pay_per_use","cloud_hybrid","borrowed","hardware"}
UNITS={"concurrent_seat","named_seat","node_seat","token","subscription","usage_unit"}

@dataclass(frozen=True)
class PoolRevision:
    organization:str
    vendor:str
    pool:str
    contract:str
    model:str
    unit:str
    products:tuple[str,...]
    capacity:int|None
    reserved:int|None
    valid_from:datetime
    valid_to:datetime
    recorded_at:datetime
    revision:int
    data_mode:str="fixture"

    def key(self):return (self.organization,self.vendor,self.pool)

def _validate(r):
    if not isinstance(r,PoolRevision) or r.data_mode!="fixture":raise ContractError("fixture pool required")
    if not all(isinstance(v,str) and v for v in (*r.key(),r.contract,*r.products)) or not r.products or len(set(r.products))!=len(r.products):raise ContractError("invalid pool identity/products")
    if r.model not in MODELS or r.unit not in UNITS:raise ContractError("unknown model/unit")
    if r.model=="floating" and r.unit!="concurrent_seat" or r.model=="token" and r.unit!="token":raise ContractError("model/unit mismatch")
    if any(v is not None and (type(v) is not int or v<0) for v in (r.capacity,r.reserved)):raise ContractError("invalid count")
    if r.capacity is not None and r.reserved is not None and r.reserved>r.capacity:raise ContractError("reserve exceeds capacity")
    if utc(r.valid_from)>=utc(r.valid_to) or type(r.revision) is not int or r.revision<1:raise ContractError("invalid interval/version")
    utc(r.recorded_at)

def pool_snapshot(revisions, *, organization,at,as_of,products=None):
    """As-of effective revisions; never duplicate one pool because products overlap."""
    at,as_of=utc(at),utc(as_of)
    if at>as_of:raise ContractError("effective date after as-of")
    visible={}
    for r in revisions:
        _validate(r)
        if r.organization!=organization or utc(r.recorded_at)>as_of:continue
        key=(*r.key(),utc(r.valid_from))
        old=visible.get(key)
        if old and r.revision==old.revision and r!=old:raise ContractError("conflicting pool revision")
        if old is None or r.revision>old.revision:visible[key]=r
    active={}
    for r in visible.values():
        if utc(r.valid_from)<=at<utc(r.valid_to):active.setdefault(r.key(),[]).append(r)
    results=[]
    for key,rows in sorted(active.items()):
        if products is not None and not any(set(r.products)&set(products) for r in rows):continue
        if len(rows)!=1:
            results.append({"pool_key":key,"status":"ambiguous","capacity":None,"unit":None,"revision":None,"reserved":None,"available_unreserved":None,"products":tuple(sorted({p for r in rows for p in r.products})),"valid_to":None,"contract":None})
            continue
        r=rows[0]
        results.append({"pool_key":key,"status":"known" if r.capacity is not None else "unknown",
                        "capacity":r.capacity,"unit":r.unit,"revision":r.revision,"reserved":r.reserved,
                        "available_unreserved":r.capacity-r.reserved if r.capacity is not None and r.reserved is not None else None,
                        "products":r.products,"valid_to":utc(r.valid_to),"contract":r.contract})
    return results

def totals_by_unit(snapshot):
    totals={};seen=set();ambiguous=False
    for r in snapshot:
        key=r["pool_key"]
        if key in seen:raise ContractError("duplicate pool snapshot")
        seen.add(key)
        if r["unit"] is None:ambiguous=True;continue
        unit=r["unit"];v=r["capacity"];validate_number(v)
        if unit not in totals:totals[unit]=0
        if v is None or totals[unit] is None:totals[unit]=None
        else:totals[unit]+=v
    if ambiguous:totals={unit:None for unit in totals}
    return {"by_unit":totals,"ambiguous_pool":ambiguous}

def renewals(snapshot,*,from_at,to_at):
    start,end=utc(from_at),utc(to_at)
    if start>=end:raise ContractError("invalid renewal window")
    return sorted((r for r in snapshot if r["valid_to"] is not None and start<=r["valid_to"]<end),key=lambda r:(r["valid_to"],r["pool_key"]))
