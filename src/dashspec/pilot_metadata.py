"""Offline structural drift report for two private SQL wizard metadata snapshots.

No SQL queries and no raw metadata in the returned support report. Recompute
mapping compatibility from the captured columns/keys, not stored review claims.
"""
import json
from pathlib import Path

from .pilot_profile import _path, _unique
from .pilot_preflight import DOMAINS
from .pilot_wizard import inspect_mapping, validate_profile

MAX_BYTES=1024*1024
COL_KEYS={"name","sql_type","max_length_bytes","precision","scale","nullable"}


def read_review(path, forbidden_root):
    p=_path(path,forbidden_root)
    if not p.is_file() or p.stat().st_size>MAX_BYTES:
        raise ValueError("invalid review file")
    with p.open("rb") as f:
        raw=f.read(MAX_BYTES+1)
    if len(raw)>MAX_BYTES:
        raise ValueError("review cap exceeded")
    return json.loads(raw.decode("utf-8"),object_pairs_hook=_unique)


def _review(doc):
    if not isinstance(doc,dict) or set(doc)!={"scope","sources"} or doc["scope"]!="metadata_only":
        raise ValueError("private metadata review required")
    sources=doc["sources"]
    if not isinstance(sources,dict) or set(sources)!=set(DOMAINS):
        raise ValueError("two private metadata sources required")
    validate_profile({d:sources[d]["target"] for d in DOMAINS})
    for d in DOMAINS:
        item=sources[d]
        if not isinstance(item,dict) or not set(item)<={"target","objects","columns","keys","mapping_review"}:
            raise ValueError("invalid review section")
        if ("columns" in item)!=("keys" in item):
            raise ValueError("paired column/key metadata required")
    return sources


def _structure(item,domain):
    if "columns" not in item:
        return None
    cols,keys=item["columns"],item["keys"]
    if not isinstance(cols,list) or not 1<=len(cols)<=256 or not isinstance(keys,list) or len(keys)>256:
        raise ValueError("metadata cap")
    by_name={}
    for c in cols:
        if (not isinstance(c,dict) or set(c)!=COL_KEYS or any(not isinstance(c[k],str) or not 1<=len(c[k])<=128 for k in ("name","sql_type"))
            or type(c["nullable"]) is not bool or any(type(c[k]) is not int or not -1<=c[k]<=65535 for k in ("max_length_bytes","precision","scale"))
            or c["name"] in by_name):
            raise ValueError("invalid column metadata")
        by_name[c["name"]]=tuple(c[k] for k in ("sql_type","max_length_bytes","precision","scale","nullable"))
    key_set=set()
    for key in keys:
        if (not isinstance(key,dict) or set(key)!={"primary","columns"} or type(key["primary"]) is not bool
            or not isinstance(key["columns"],list) or not 1<=len(key["columns"])<=256
            or any(not isinstance(n,str) or n not in by_name for n in key["columns"])
            or len(set(key["columns"]))!=len(key["columns"])):
            raise ValueError("invalid key metadata")
        key_set.add((key["primary"],tuple(key["columns"])))
    review=inspect_mapping(domain,item["target"]["columns"],cols,keys)
    return by_name,key_set,review["structural_mapping_complete"]


def compare_reviews(before,after):
    a,b=_review(before),_review(after)
    result={"scope":"offline_metadata_drift","production_ready":False,"sql_access":"NOT RUN","sources":{}}
    for d in DOMAINS:
        one,two=_structure(a[d],d),_structure(b[d],d)
        row={"status":"NOT RUN","target_changed":a[d]["target"]!=b[d]["target"],
             "added_columns":None,"removed_columns":None,"changed_columns":None,
             "mapped_changes":None,"unique_keys_changed":None,"mapping_complete":None,
             "next_step_ru":"Получить согласованные метаданные обоих снимков; не читать данные."}
        if row["target_changed"]:
            row.update(status="BLOCKED",next_step_ru="Изменена карта или объект. Повторно согласовать с DBA; не применять старые результаты.")
        elif one is not None and two is not None:
            old,old_keys,old_complete=one
            new,new_keys,new_complete=two
            added=set(new)-set(old);removed=set(old)-set(new)
            changed={name for name in set(old)&set(new) if old[name]!=new[name]}
            mapped=set(b[d]["target"]["columns"].values())
            mapped_changes=len((added|removed|changed)&mapped)
            key_change=old_keys!=new_keys
            critical=bool(mapped_changes or key_change or not old_complete or not new_complete)
            drift=bool(added or removed or changed)
            row.update(status="BLOCKED" if critical else "REVIEW" if drift else "UNCHANGED",
                       added_columns=len(added),removed_columns=len(removed),changed_columns=len(changed),
                       mapped_changes=mapped_changes,unique_keys_changed=key_change,mapping_complete=new_complete,
                       next_step_ru="DBA: перепроверить ключи, типы и карту; загрузку не разрешать." if critical else
                       "DBA: проверить изменения немаппированных столбцов." if drift else
                       "Структурных расхождений не обнаружено. Семантика и доступ к SQL не подтверждены.")
        result["sources"][d]=row
    states={x["status"] for x in result["sources"].values()}
    result["status"]="BLOCKED" if "BLOCKED" in states else "NOT RUN" if "NOT RUN" in states else "REVIEW"
    return result
