"""M11 fixture project attribution; no inference from application, user or hostname."""
from dataclasses import dataclass
from datetime import datetime
from .core import ContractError
from .intervals import utc

@dataclass(frozen=True)
class ProjectLink:
    organization:str
    entity_kind:str
    entity_id:str
    project:str
    discipline:str
    stage:str
    valid_from:datetime
    valid_to:datetime
    recorded_at:datetime
    revision:int
    data_mode:str="fixture"

def attribute(links,*,organization,entity_kind,entity_id,start,end,as_of):
    """Split explicit interval at known project-link boundaries, preserve gaps/conflicts."""
    start,end,as_of=utc(start),utc(end),utc(as_of)
    if start>=end or end>as_of:raise ContractError("invalid attribution range")
    visible={}
    for x in links:
        if not isinstance(x,ProjectLink) or x.data_mode!="fixture":raise ContractError("fixture link required")
        if x.entity_kind not in ("session","device","user") or not all(isinstance(v,str) and v for v in (x.organization,x.entity_id,x.project,x.discipline,x.stage)):
            raise ContractError("invalid project linkage")
        a,b=utc(x.valid_from),utc(x.valid_to)
        if a>=b or type(x.revision) is not int or x.revision<1:raise ContractError("invalid link interval/version")
        if (x.organization,x.entity_kind,x.entity_id)!=(organization,entity_kind,entity_id) or utc(x.recorded_at)>as_of:continue
        old=visible.get(a)
        if old and x.revision==old.revision and old!=x:raise ContractError("conflicting project revision")
        if old is None or x.revision>old.revision:visible[a]=x
    selected=[x for x in visible.values() if utc(x.valid_from)<end and utc(x.valid_to)>start]
    bounds={start,end}
    for x in selected:bounds.update((max(start,utc(x.valid_from)),min(end,utc(x.valid_to))))
    points=sorted(bounds);result=[]
    for a,b in zip(points,points[1:]):
        candidates=[x for x in selected if utc(x.valid_from)<=a and utc(x.valid_to)>=b]
        unique={(x.project,x.discipline,x.stage) for x in candidates}
        status="attributed" if len(unique)==1 else "unknown" if not unique else "ambiguous"
        project,discipline,stage=next(iter(unique)) if status=="attributed" else (None,None,None)
        result.append({"start":a,"end":b,"seconds":(b-a).total_seconds(),"status":status,
                       "project":project,"discipline":discipline,"stage":stage,
                       "evidence":tuple(sorted((x.project,x.revision,utc(x.valid_from).isoformat()) for x in candidates))})
    return result
