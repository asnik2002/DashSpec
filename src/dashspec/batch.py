"""M05: offline reference for atomic ingest; not a database or production adapter."""
from copy import deepcopy
from collections import Counter
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from uuid import UUID
import json
from hashlib import sha256
import re
from .core import ContractError, validate_source

def _hash(value):
    try:
        return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False,
                                 separators=(",", ":")).encode()).hexdigest()
    except (TypeError, ValueError, OverflowError) as e:
        raise ContractError("invalid batch payload") from e

def _canonical_utc(value, label):
    if not isinstance(value,str) or not value.endswith("Z"):
        raise ContractError(f"{label} requires canonical UTC")
    try:
        stamp=datetime.fromisoformat(value[:-1]+"+00:00")
    except (ValueError,OverflowError) as exc:
        raise ContractError(f"invalid {label}") from exc
    if stamp.isoformat().replace("+00:00","Z")!=value:
        raise ContractError(f"{label} requires canonical UTC")
    return stamp


def _validate_poll_identity(row):
    """Verify the existing POLL normalization envelope, not an inferred source schema."""
    normalized = row.get("normalized")
    when = row.get("event_time_utc")
    record = row.get("source_record_id")
    if not isinstance(normalized, dict) or not isinstance(when,str) or not when:
        raise ContractError("POLL normalized payload and timestamp required")
    try:
        group = [normalized[k] for k in ("user_name","computer_name","executable_name")] + [when]
    except KeyError as exc:
        raise ContractError("POLL grouping fields required") from exc
    if any(not isinstance(v,str) or not v.strip() for v in group):
        raise ContractError("invalid POLL grouping fields")
    if record is not None and (not isinstance(record,str) or not record.strip()):
        raise ContractError("invalid POLL source record")
    expected_kind = "source_record" if record is not None else "provisional"
    if (row["key_kind"] != expected_kind or
        row["event_key"] != _hash(["SRC-POLL","POLL",record if record is not None else group]) or
        row["content_hash"] != _hash([when,normalized])):
        raise ContractError("POLL identity or content digest mismatch")
    # A caller can recompute a digest for an invalid envelope. Validate the
    # original normalizer's semantic invariants before accepting the revision.
    from .source_adapters import normalize_poll
    event=_canonical_utc(when,"event timestamp")
    receipt=_canonical_utc(row.get("received_at_utc"),"receipt timestamp")
    modified=row.get("source_modified_at_utc")
    if modified is not None and _canonical_utc(modified,"modification timestamp")>receipt:
        raise ContractError("source modification after receipt")
    try:
        local=event.astimezone(ZoneInfo(normalized.get("timezone_name")))
    except (ZoneInfoNotFoundError,TypeError,ValueError,OverflowError) as exc:
        raise ContractError("invalid normalized POLL timezone") from exc
    rebuilt=normalize_poll({
        "user_name":group[0],"computer_name":group[1],"executable_name":group[2],
        "sample_time":local,"cpu_percent":normalized.get("cpu_percent")
    },timezone_name=normalized["timezone_name"],received_at=receipt,
       source_record_id=record,fixture=True)
    if (type(normalized.get("source_offset_minutes")) is not int or
        normalized!=rebuilt["normalized"] or row.get("business_day")!=rebuilt["business_day"]):
        raise ContractError("inconsistent normalized POLL payload or business day")
    status=row.get("day_status")
    if status not in ("provisional","awaiting_close","closed","corrected","incomplete") or (
        rebuilt["day_status"]=="provisional" and status!="provisional"
    ):
        raise ContractError("invalid POLL maturity at receipt")

def empty_fixture_state():
    return {"batches": {}, "revisions": {}, "cursors": {}, "quarantine": {}}

def apply_fixture_batch(state, *, batch_id, source, channel, cursor_before, cursor_after,
                        rows, rejected=(), complete=True, preview=False):
    """Pure transaction plan: preserve raw alternatives and multiplicity per batch.
    No cursor advancement on partial read; no source deletion or current-revision guess.
    Rejected entries are synthetic raw inputs with error reason. Caller owns retry.
    """
    validate_source(source, channel, fixture=True, profile="test")
    if type(complete) is not bool or type(preview) is not bool:
        raise ContractError("explicit batch mode required")
    try: batch_id = str(UUID(batch_id))
    except (ValueError, TypeError, AttributeError) as e: raise ContractError("invalid batch ID") from e
    for cursor in (cursor_before, cursor_after):
        if cursor is not None and (not isinstance(cursor, str) or len(cursor)>512):
            raise ContractError("invalid opaque cursor")
    scope = (source, channel)
    try:
        rows, rejected = list(rows), list(rejected)
    except TypeError as exc:
        raise ContractError("batch rows and quarantine must be iterable") from exc
    for row in rows:
        if not isinstance(row,dict) or (row.get("source_id"), row.get("channel_id")) != scope or row.get("data_mode") != "fixture":
            raise ContractError("fixture/source scope mismatch")
        if row.get("key_kind") not in ("source_record", "provisional", "snapshot"):
            raise ContractError("key kind required")
        for field in ("event_key", "content_hash"):
            if not isinstance(row.get(field), str) or not re.fullmatch("[0-9a-f]{64}",row[field]):
                raise ContractError("invalid observation digest")
        if scope == ("SRC-POLL","POLL"):
            _validate_poll_identity(row)
    for item in rejected:
        if not isinstance(item,dict) or item.get("data_mode") != "fixture" or "raw" not in item or not item.get("reason"):
            raise ContractError("fixture quarantine requires raw and reason")
    signature = _hash([source, channel, cursor_before, cursor_after, rows, rejected, complete])
    old = state["batches"].get(batch_id)
    if old:
        if old["signature"] != signature: raise ContractError("batch ID reuse with different input")
        return deepcopy(state), deepcopy(old)
    if state["cursors"].get(scope) != cursor_before:
        raise ContractError("stale cursor; retry with last committed position")
    new = deepcopy(state)
    counts = Counter()
    statuses = {}
    if complete:
        for row in rows:
            key = (*scope, row["event_key"])
            revisions = new["revisions"].setdefault(key, [])
            # Source modification time distinguishes A->B->A if known. Without
            # it retain distinct contents only; do not infer source chronology.
            identity = (row["content_hash"], row.get("source_modified_at_utc"))
            match = next((r for r in revisions if (r["content_hash"],r.get("source_modified_at_utc")) == identity),None)
            if revisions and any(r["key_kind"]!=row["key_kind"] for r in revisions):
                raise ContractError("conflicting event key kind")
            if match is not None and any(match.get(field)!=row.get(field) for field in
                ("normalized","business_day","key_kind","source_record_id","event_time_utc")):
                raise ContractError("conflicting payload for identical revision digest")
            if match is None:
                match = dict(deepcopy(row), revision=len(revisions)+1, first_batch_id=batch_id)
                revisions.append(match)
            counts[(row["event_key"], match["revision"])] += 1
            statuses[row["event_key"]] = ("conflict" if row["key_kind"] == "provisional" and
                                          len({r["content_hash"] for r in revisions}) > 1 else "unresolved")
        new["cursors"][scope] = cursor_after
    else:
        # Entire incomplete response preserved as quarantined input, never published.
        rejected.extend({"data_mode":"fixture","raw":row,"reason":"incomplete batch"} for row in rows)
    new["quarantine"][batch_id] = deepcopy(rejected)
    result = {"signature":signature,"status":"completed" if complete else "failed",
              "evidence": [{"event_key":k,"revision":r,"occurrence_count":n,"identity_quality":statuses[k]}
                           for (k,r),n in sorted(counts.items())],
              "rejected_count":len(rejected),"cursor_after":cursor_after if complete else cursor_before}
    new["batches"][batch_id] = deepcopy(result)
    return (deepcopy(state) if preview else new), result
