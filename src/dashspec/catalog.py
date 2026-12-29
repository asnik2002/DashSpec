"""M03 versioned source aliases, exact scope; never merge external identities by name."""
from dataclasses import dataclass
from datetime import datetime
from .core import ContractError, validate_source
from .intervals import utc

@dataclass(frozen=True)
class Alias:
    organization: str
    source: str
    channel: str
    entity_kind: str
    external_id: str
    canonical_id: str
    version_id: str | None
    revision: int
    valid_from: datetime
    valid_to: datetime | None
    recorded_at: datetime
    data_mode: str="fixture"

    def key(self):
        return (self.organization,self.source,self.channel,self.entity_kind,self.external_id)

def _validate(a):
    if not isinstance(a,Alias) or a.data_mode!="fixture": raise ContractError("fixture alias required")
    validate_source(a.source,a.channel,fixture=True,profile="test")
    if a.entity_kind not in ("executable","feature","product","user","device","pool"):
        raise ContractError("invalid alias kind")
    if not all(isinstance(x,str) and x for x in (a.organization,a.external_id,a.canonical_id)):
        raise ContractError("explicit identities required")
    if type(a.revision) is not int or a.revision<1: raise ContractError("invalid revision")
    utc(a.recorded_at); start=utc(a.valid_from)
    if a.valid_to is not None and utc(a.valid_to)<=start: raise ContractError("invalid interval")

def resolve_alias(aliases, *, organization,source,channel,entity_kind,external_id,event_at,as_of):
    """Choose visible mapping revisions for each identical effective start.
    Concurrent overlapping effective intervals are ambiguous, not silently ranked.
    Case is retained; source-specific normalization requires an approved mapping rule.
    """
    validate_source(source,channel,fixture=True,profile="test")
    event_at,as_of=utc(event_at),utc(as_of)
    key=(organization,source,channel,entity_kind,external_id)
    visible={}
    for a in aliases:
        _validate(a)
        if a.key()!=key or utc(a.recorded_at)>as_of: continue
        start=utc(a.valid_from)
        old=visible.get(start)
        if old and a.revision==old.revision and old!=a: raise ContractError("conflicting mapping revision")
        if old is None or a.revision>old.revision: visible[start]=a
    matches=[a for start,a in visible.items() if start<=event_at and (a.valid_to is None or event_at<utc(a.valid_to))]
    status="mapped" if len(matches)==1 else "unknown" if not matches else "ambiguous"
    return {"status":status,"external_ref":key,"canonical_id":matches[0].canonical_id if status=="mapped" else None,
            "version_id":matches[0].version_id if status=="mapped" else None,
            "candidates":tuple(sorted((a.canonical_id,a.revision,utc(a.valid_from).isoformat()) for a in matches))}

def preview_aliases(history, proposals):
    """Append-only dry-run; caller must authorize and recheck snapshot before SQL publish."""
    result=list(history)
    for a in proposals:
        _validate(a)
        previous=[x for x in result if x.key()==a.key() and utc(x.valid_from)==utc(a.valid_from)]
        if previous:
            last=max(previous,key=lambda x:x.revision)
            if a==last: continue
            if a.revision!=last.revision+1 or utc(a.recorded_at)<=utc(last.recorded_at):
                raise ContractError("stale or nonmonotonic alias revision")
        elif a.revision!=1: raise ContractError("new alias must start at revision 1")
        result.append(a)
    return tuple(result)
