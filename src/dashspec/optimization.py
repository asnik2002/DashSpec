"""M17 bounded, purely hypothetical fixture seat scenario. No external actions."""
from .core import ContractError

def seat_scenario(*,scenario_id,version,capacity,observed_peak,buffer,reserved,
                  min_capacity,max_capacity,step,unit_cost_minor,currency,closed_complete,
                  contract_allows_change,evidence_refs,data_mode):
    if data_mode!="fixture" or not scenario_id or type(version) is not int or version<1 or not evidence_refs:
        raise ContractError("fixture scenario provenance required")
    if any(type(v) is not bool for v in (closed_complete,contract_allows_change)):raise ContractError("explicit evidence flags required")
    for v in (capacity,observed_peak,buffer,reserved,min_capacity,max_capacity,step,unit_cost_minor):
        if v is not None and (type(v) is not int or v<0):raise ContractError("nonnegative integer required")
    if any(v is None for v in (buffer,reserved,min_capacity,max_capacity,step,unit_cost_minor)) or not step or min_capacity>max_capacity or not currency:
        raise ContractError("explicit scenario constraints required")
    if capacity is not None and reserved>capacity:raise ContractError("reserve exceeds baseline")
    known=closed_complete and capacity is not None and observed_peak is not None
    proposed=None;reason="insufficient_closed_evidence"
    if known and not contract_allows_change:reason="contract_restriction"
    elif known:
        required=max(min_capacity,observed_peak+buffer,reserved)
        target=min_capacity+max(0,(required-min_capacity+step-1)//step)*step
        if target>max_capacity:reason="infeasible"
        else:proposed=target;reason="fixture_capacity_scenario"
    cost=None if proposed is None else proposed*unit_cost_minor
    baseline_cost=None if capacity is None else capacity*unit_cost_minor
    return {"scenario_id":scenario_id,"version":version,
            "input":{"data_mode":"fixture","unit":"concurrent_seat","currency":currency,"peak":observed_peak,"buffer":buffer,"reserved":reserved,"min":min_capacity,"max":max_capacity,"step":step,"unit_cost_minor":unit_cost_minor},
            "baseline":{"capacity":capacity,"cost_minor":baseline_cost},
            "proposed_result":{"capacity":proposed,"cost_minor":cost,"delta_cost_minor":None if cost is None else cost-baseline_cost,"reason":reason,"external_actions":False},
            "assumptions":["constant fixture cost per seat","reserve is part of total capacity","peak is not future guaranteed demand"],
            "uncertainty":{"future_demand":"unknown","contract_change_confirmed":contract_allows_change},
            "evidence_refs":list(evidence_refs),"status":"proposed" if proposed is not None else "blocked","approval":None}
