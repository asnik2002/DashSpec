"""M16 fixture cost allocation, integer minor units, no currency or tax guesses."""
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from .core import ContractError
from .intervals import utc

def _minor(value):
    if type(value) is not int or value<0:raise ContractError("nonnegative integer minor units required")
    return value

def convert_minor(amount,*,currency,target,rate,rate_at,as_of,rate_ref,source_scale,target_scale):
    _minor(amount)
    if not all(isinstance(x,str) and x for x in (currency,target,rate_ref)) or any(type(x) is not int or not 0<=x<=8 for x in (source_scale,target_scale)):
        raise ContractError("explicit currency/scale/rate provenance required")
    if utc(rate_at)>utc(as_of):raise ContractError("future FX evidence")
    if not isinstance(rate,(str,Decimal)):raise ContractError("exact decimal rate required")
    try:r=Decimal(rate)
    except InvalidOperation as e:raise ContractError("invalid rate") from e
    if not r.is_finite() or r<=0 or (currency==target and r!=1):raise ContractError("invalid FX rate")
    converted=int((Decimal(amount)*r*Decimal(10)**(target_scale-source_scale)).quantize(Decimal(1),rounding=ROUND_HALF_UP))
    return {"amount_minor":converted,"currency":target,"source_minor":amount,"source_currency":currency,
            "rate":str(r),"rate_at":utc(rate_at),"rate_ref":rate_ref,"target_scale":target_scale}

def allocate_cost(total_minor,*,currency,weights,unknown_weight,rule_version,coverage_closed,evidence_refs):
    """Largest remainder rounding on explicit nonnegative integer weights.
    Unknown weight gets its own remainder bucket. No weight/closed coverage => no allocation.
    """
    total=_minor(total_minor);_minor(unknown_weight)
    if not isinstance(currency,str) or not currency or not isinstance(rule_version,str) or not rule_version or type(coverage_closed) is not bool or not evidence_refs:
        raise ContractError("explicit cost provenance required")
    if not isinstance(weights,dict) or any(not isinstance(k,str) or not k or k=="__unknown__" for k in weights):raise ContractError("invalid allocation key")
    for w in weights.values():_minor(w)
    all_weights={**weights,"__unknown__":unknown_weight};denom=sum(all_weights.values())
    if not coverage_closed or denom==0:
        return {"currency":currency,"allocated":{},"unallocated_minor":total,"total_minor":total,"rule_version":rule_version,"status":"unknown","evidence_refs":tuple(evidence_refs)}
    floors={k:total*w//denom for k,w in all_weights.items()}
    ranks=sorted(all_weights,key=lambda k:(-(total*all_weights[k]%denom),k))
    for k in ranks[:total-sum(floors.values())]:floors[k]+=1
    remainder=floors.pop("__unknown__")
    return {"currency":currency,"allocated":floors,"unallocated_minor":remainder,"total_minor":total,"rule_version":rule_version,"status":"closed","evidence_refs":tuple(evidence_refs)}

def cost_per_hour_minor(amount_minor,seconds,*,coverage_closed):
    _minor(amount_minor)
    if seconds is not None:_minor(seconds)
    if type(coverage_closed) is not bool:raise ContractError("explicit coverage required")
    return None if not coverage_closed or not seconds else int((Decimal(amount_minor)*3600/seconds).quantize(Decimal(1),rounding=ROUND_HALF_UP))
