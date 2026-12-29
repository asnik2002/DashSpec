"""Candidate pure normalization for source-specific observations.

No sockets, subprocess execution, SQL connection, endpoint probing, or source changes.
Inputs are fixture data or separately authorized read-only extracts.
"""
from __future__ import annotations
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from hashlib import sha256
import json
import re
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from .core import ContractError

POLL_FIELDS = ("user_name","computer_name","executable_name","sample_time","cpu_percent")

def _key(value: object) -> str:
    return sha256(json.dumps(value,ensure_ascii=False,separators=(",",":"),sort_keys=True).encode("utf-8")).hexdigest()

def _text(value: object, max_len: int, label: str) -> str:
    if not isinstance(value,str) or not value.strip() or len(value.encode("utf-16-le", errors="surrogatepass"))//2>max_len or any(ord(c)<32 or 0xD800<=ord(c)<=0xDFFF for c in value):
        raise ContractError(f"invalid {label}")
    return value

def _aware(value: object) -> datetime:
    if not isinstance(value,datetime):
        try:
            value=datetime.fromisoformat(str(value).replace("Z","+00:00"))
        except (ValueError,OverflowError) as e: raise ContractError("invalid timestamp") from e
    return value

def _utc(value: datetime) -> str:
    if not isinstance(value,datetime):
        raise ContractError("explicit datetime required")
    try:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ContractError("timezone required")
        return value.astimezone(timezone.utc).isoformat().replace("+00:00","Z")
    except (TypeError,ValueError,OverflowError) as exc:
        raise ContractError("invalid UTC timestamp") from exc


def _fixture_mode(fixture):
    if type(fixture) is not bool:
        raise ContractError("explicit fixture flag required")

def _local(value: object, zone_name: str) -> datetime:
    try: zone=ZoneInfo(zone_name)
    except (ZoneInfoNotFoundError,ValueError,TypeError) as e: raise ContractError("explicit valid source timezone required") from e
    value=_aware(value)
    if value.tzinfo is not None and value.utcoffset() is None:
        raise ContractError("invalid explicit timestamp offset")
    if value.tzinfo is None:
        # Reject ambiguous/absent wall times rather than guessing a DST fold.
        valid=[]
        for fold in (0,1):
            a=value.replace(tzinfo=zone,fold=fold)
            roundtrip=a.astimezone(timezone.utc).astimezone(zone)
            if roundtrip.replace(tzinfo=None)==value and a.utcoffset()==roundtrip.utcoffset():
                if all(v.utcoffset()!=a.utcoffset() for v in valid): valid.append(a)
        if len(valid)!=1: raise ContractError("ambiguous or nonexistent local time; explicit source offset required")
        return valid[0]
    # A direct same-zone astimezone call can accept a nonexistent wall time.
    candidate=value.astimezone(timezone.utc).astimezone(zone)
    if candidate.utcoffset()!=value.utcoffset() or candidate.replace(tzinfo=None)!=value.replace(tzinfo=None):
        raise ContractError("explicit offset conflicts with configured source zone")
    return candidate

def _cpu(value: object) -> str | None:
    if value is None: return None
    if isinstance(value,bool): raise ContractError("invalid cpu percentage")
    try:
        parsed=Decimal(str(value))
        if not parsed.is_finite() or parsed<0 or parsed>100:
            raise ContractError("CPU outside provisional 0..100; retain raw row for review")
        normalized=format(parsed.quantize(Decimal("0.0001")),"f")
        if Decimal(normalized)!=parsed: raise ContractError("CPU precision exceeds candidate SQL scale; retain raw row")
        return "0.0000" if parsed==0 else normalized
    except InvalidOperation as e: raise ContractError("invalid CPU precision or format") from e

def normalize_poll(row: dict, *, timezone_name: str, received_at: datetime,
                   field_map: dict[str,str] | None=None, fixture: bool=False,
                   source_record_id: str | None=None) -> dict:
    """Exactly five known logical fields; physical map and source stable key are unknown.
    Candidate hash is a grouping hypothesis, never proof of process identity.
    """
    _fixture_mode(fixture)
    if not isinstance(row,dict):
        raise ContractError("mapped POLL record required")
    field_map=field_map if field_map is not None else {k:k for k in POLL_FIELDS}
    if not isinstance(field_map,dict) or set(field_map)!=set(POLL_FIELDS) or any(not isinstance(v,str) or not v.strip() for v in field_map.values()) or len(set(field_map.values()))!=len(POLL_FIELDS):
        raise ContractError("five distinct logical-to-physical field mappings required")
    try: vals={k:row[field_map[k]] for k in POLL_FIELDS}
    except KeyError as e: raise ContractError("missing mapped input field") from e
    user=_text(vals["user_name"],512,"user_name")
    host=_text(vals["computer_name"],512,"computer_name")
    executable=_text(vals["executable_name"],1024,"executable_name")
    local=_local(vals["sample_time"],timezone_name)
    if local.minute%5 or local.second or local.microsecond:
        raise ContractError("timestamp not on the five-minute grid")
    when=_utc(local); received_utc=_utc(received_at)
    if local.astimezone(timezone.utc)>received_at.astimezone(timezone.utc):
        raise ContractError("POLL observation after receipt; retain raw row for review")
    source_record_id=None if source_record_id is None else _text(source_record_id,512,"source_record_id")
    cpu=_cpu(vals["cpu_percent"])
    # Case and original executable string retained; don't guess domain, PID, version or product.
    group=[user,host,executable,when]
    normalized={"user_name":user,"computer_name":host,"executable_name":executable,
                "sample_local":local.replace(tzinfo=None).isoformat(),"timezone_name":timezone_name,
                "source_offset_minutes":int(local.utcoffset().total_seconds()/60),"cpu_percent":cpu}
    business_day=local.date().isoformat()
    day_status="provisional" if local.date()>=received_at.astimezone(local.tzinfo).date() else "awaiting_close"
    return {"source_id":"SRC-POLL","channel_id":"POLL","source_record_id":source_record_id,
            "event_key":_key(["SRC-POLL","POLL",source_record_id] if source_record_id is not None else ["SRC-POLL","POLL",group]),
            "key_kind":"source_record" if source_record_id is not None else "provisional",
            "content_hash":_key([when,normalized]),"event_time_utc":when,"received_at_utc":received_utc,
            "source_modified_at_utc":None,"business_day":business_day,"day_status":day_status,
            "data_mode":"fixture" if fixture else "observed","identity_quality":"provisional",
            "normalized":normalized}

def batch_evidence(observations: list[dict]) -> list[dict]:
    """Group exact repeats inside a single read; never collapse different CPU values.
    Group conflicts are provisional, not a promise of correct source deduplication.
    A later overlapping read is a separate batch, not additional process instances.
    """
    counts=Counter((o["event_key"],o["content_hash"]) for o in observations)
    hashes={}
    for key,content in counts: hashes.setdefault(key,set()).add(content)
    return [{"event_key":k,"content_hash":c,"occurrence_count":n,
             "identity_quality":"conflict" if len(hashes[k])>1 else "provisional"}
            for (k,c),n in sorted(counts.items())]

def guardant_gcc_session_request(page: int, limit: int) -> dict:
    """Documented GCC active sessions GET only; legacy Guardant Net is not assumed GCC."""
    if type(page) is not int or type(limit) is not int or page<1 or not 1<=limit<=1000:
        raise ContractError("invalid page/limit")
    return {"method":"GET","path":"/v1.0/lm/sessions","query":{"page":page,"limit":limit}}

def _id(value: object, label: str) -> str:
    if isinstance(value,bool) or not isinstance(value,(str,int)): raise ContractError(f"invalid {label}")
    return _text(str(value),256,label)

def _nonnull_integer(v: object, label: str) -> int:
    if type(v) is not int or v<0: raise ContractError(f"invalid {label}")
    return v

def _optional_name(x: object, field: str) -> str | None:
    return None if x is None else _text(x,512,field)

def _optional_nested_name(session: dict, field: str) -> str | None:
    value=session.get(field)
    if value is None:
        return None
    if not isinstance(value,dict):
        raise ContractError(f"invalid Guardant {field} object")
    return _optional_name(value.get("name"),field)

def normalize_guardant_pages(pages: list[tuple[dict,int]], *, observed_at: datetime, fixture: bool=False) -> list[dict]:
    """Parse only complete pages with matching X-Total-Count supplied by caller.
    Counts are active session observations, not guaranteed equal to occupied licenses.
    """
    _fixture_mode(fixture)
    stamp=_utc(observed_at)
    if not isinstance(pages,list) or not pages or any(
        not isinstance(page,(tuple,list)) or len(page)!=2 for page in pages
    ):
        raise ContractError("explicit response page pairs required")
    total=_nonnull_integer(pages[0][1],"X-Total-Count")
    results=[]; seen=set()
    for payload, count in pages:
        if type(count) is not int or count!=total or not isinstance(payload,dict) or "status" in payload or not isinstance(payload.get("sessions"),list):
            raise ContractError("inconsistent or unsuccessful Guardant response")
        if not payload["sessions"] and (total!=0 or len(pages)!=1):
            raise ContractError("unexpected empty Guardant response page")
        for session in payload["sessions"]:
            try:
                sid=_id(session["sessionId"],"sessionId")
                key=_id(session["dongle"]["dongleInfo"]["dongleId"],"dongleId")
                manager=_id(session["dongle"]["lm"]["lmsId"],"lmsId")
                product=_id(session["product"]["productNumber"],"productNumber")
                feature=_id(session["feature"]["featureNumber"],"featureNumber")
                issued=_nonnull_integer(session["issueTime"],"issueTime")
                issued_at=datetime.fromtimestamp(issued,timezone.utc)
                checkout=_utc(issued_at)
                if issued_at>observed_at.astimezone(timezone.utc):
                    raise ContractError("session begins after snapshot")
                identity=(manager,key,sid,issued)
                if identity in seen: raise ContractError("duplicate session across pages; snapshot unstable")
                seen.add(identity)
                results.append({"source_id":"SRC-GUARD","channel_id":"GUARD","event_key":_key([identity,stamp]),
                                "event_time_utc":stamp,"data_mode":"fixture" if fixture else "observed",
                                "metric":"active_session_observed","unit":"session","value":1,"session_ref":_key(identity),
                                "license_manager_ref":manager,"key_ref":key,"product_ref":product,"feature_ref":feature,
                                "checkout_utc":checkout,"computer_name":_optional_nested_name(session,"host"),
                                "user_name":_optional_nested_name(session,"user"),
                                "process_name":_optional_name(session.get("processName"),"process")})
            except ContractError: raise
            except (KeyError,TypeError,AttributeError,OverflowError,OSError,ValueError) as e: raise ContractError("missing or malformed Guardant documented session fields") from e
    if len(results)!=total: raise ContractError("incomplete Guardant snapshot")
    return results

def flexlm_count_command(executable: str, license_server: str, feature: str, timeout_seconds: int, *, count_only_supported: bool) -> list[str]:
    """Prepare argv, never execute. Administrator configures exact licensed tool and server.
    Require documented feature query and version-confirmed --no-user-info option.
    """
    from pathlib import PureWindowsPath, PurePosixPath
    if count_only_supported is not True: raise ContractError("count-only lmstat capability not confirmed")
    if not isinstance(executable,str) or any(ord(c)<32 or 0xD800<=ord(c)<=0xDFFF for c in executable) or not (PureWindowsPath(executable).is_absolute() or PurePosixPath(executable).is_absolute()):
        raise ContractError("explicit configured executable path required")
    # Only the lmutil wrapper and explicit server, not environment defaults, command shells, files or arbitrary paths.
    name=PureWindowsPath(executable).name.lower()
    if name not in ("lmutil","lmutil.exe"): raise ContractError("only lmutil wrapper accepted")
    if not isinstance(license_server,str) or not re.fullmatch(r"[0-9]{1,5}@[A-Za-z0-9][A-Za-z0-9.-]{0,252}",license_server):
        raise ContractError("explicit port@host required")
    if not 1<=int(license_server.split("@")[0])<=65535: raise ContractError("invalid port")
    if not isinstance(feature,str) or not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}",feature):
        raise ContractError("invalid configured feature")
    if type(timeout_seconds) is not int or not 1<=timeout_seconds<=300: raise ContractError("invalid timeout")
    return [executable,"lmstat","-c",license_server,"-f",feature,"--no-user-info","-t",str(timeout_seconds)]

_FLEX_TOTAL=re.compile(r"^[ \t]*Users of (.+?):[ \t]*\(Total of ([0-9]+) licenses? issued;[ \t]*Total of ([0-9]+) licenses? in use\)[ \t]*$",re.I)
_FLEX_HEADER=re.compile(r"^[ \t]*Users of\b",re.I)
def normalize_flexlm_counts(text: str, *, exit_code: int, observed_at: datetime, feature: str, pool_ref: str, fixture: bool=False) -> dict:
    """Documented English totals, strict feature scope. Unavailable/malformed != zero.
    Parsing does not promise visibility of unserved, queued or shared licenses.
    """
    _fixture_mode(fixture)
    if type(exit_code) is not int or exit_code!=0 or not isinstance(text,str): raise ContractError("failed lmstat request")
    # Failure/partial-output markers cannot imply zero even if counts also present.
    if re.search(r"cannot connect|can't connect|license server down|license server machine is down|flexnet licensing error|not responding|error:",text,re.I):
        raise ContractError("lmstat reported an error")
    headers=[line for line in text.splitlines() if _FLEX_HEADER.match(line)]
    match=_FLEX_TOTAL.fullmatch(headers[0]) if len(headers)==1 else None
    if match is None or match[1].strip()!=feature:
        raise ContractError("missing, duplicate, partial or unexpected feature totals")
    # Check digit length before int conversion, including arbitrary leading zeros.
    numeric=[digits.lstrip("0") or "0" for digits in match.groups()[1:]]
    if any(len(digits)>10 for digits in numeric):
        raise ContractError("license count exceeds candidate SQL range")
    licensed,used=map(int,numeric)
    if max(licensed,used)>2147483647: raise ContractError("license count exceeds candidate SQL range")
    stamp=_utc(observed_at);pool_ref=_text(pool_ref,256,"pool_ref")
    return {"source_id":"SRC-SESS","channel_id":"SESS-FLEX","event_key":_key([pool_ref,feature,stamp]),
            "event_time_utc":stamp,"data_mode":"fixture" if fixture else "observed","pool_ref":pool_ref,
            "feature_ref":feature,"issued_count":licensed,"used_count":used,"unit":"license",
            "quality":"source_snapshot","coverage":"served-feature-only"}
