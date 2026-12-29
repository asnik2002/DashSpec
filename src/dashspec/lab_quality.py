"""Bounded full-table quality rehearsal for synthetic local SQL sources.

Unlike the date-filtered snapshot reader, inspect timestamps even if they would
not pass its SQL predicate. Never export raw rows, infer coverage, or alter data.
"""
from collections import Counter
from contextlib import closing
from datetime import date,datetime,timedelta
from pathlib import Path
from math import isfinite
import argparse
import json

from .agent_read import ident
from .core import ContractError
from .lab_snapshot import FIELDS,validate_mapping,_bounds,_connect,_marker
from .lab_postgres import validate_target,open_lab,_identity
from .lab_compat import sqlite_metadata,postgres_metadata,independent_files
from .pilot_profile import _unique


def _read_full(conn,profile,kind,backend,limit):
    m=profile[kind];cols=m["columns"]
    meta=sqlite_metadata(conn,m["table"]) if backend=="sqlite" else postgres_metadata(conn,m["schema"],m["table"])
    if not set(cols.values())<=set(meta["columns"]):raise ContractError("exact column missing")
    def q(x):
        ident(x)
        return ident(x) if backend=="sqlite" else '"'+x+'"'
    projection=", ".join(q(cols[k])+" AS "+q(k) for k in FIELDS[kind])
    table=q(m["table"]) if backend=="sqlite" else q(m["schema"])+"."+q(m["table"])
    sql="SELECT "+projection+" FROM "+table+" LIMIT "+("?" if backend=="sqlite" else "%s")
    rows=[dict(r) for r in conn.execute(sql,(limit+1,)).fetchall()]
    if len(rows)>limit:raise ContractError("quality_row_cap")
    key=cols.get("id")
    return rows, bool(key and meta["primary"]==(key,) and not meta["columns"][key]["nullable"])


def _scan(rows,kind,stable_key,start,end,products=None,names=None):
    count=Counter();nulls=Counter();days=Counter();seen=set();observations=set();buckets=set();labels=Counter()
    def marker_ok(x,prefix):
        try:_marker(x,prefix);return True
        except ContractError:return False
    for r in rows:
        count["rows"]+=1
        for k in FIELDS[kind]:
            if r[k] is None:nulls[k]+=1
        if kind!="utility":
            k=r["id"]
            if type(k) is not int:count["invalid_id"]+=1
            elif k in seen:count["duplicate_id"]+=1
            else:seen.add(k)
        if kind=="catalog":
            if not marker_ok(r["name"],"DEMO "):count["invalid_markers"]+=1
            else:labels[r["name"]]+=1
            if r["purchased"] is not None and (type(r["purchased"]) is not int or r["purchased"]<0):count["invalid_purchased"]+=1
            continue
        marker_valid=marker_ok(r["user"],"demo_") and marker_ok(r["device"],"DEMO-")
        if kind=="process":
            if r["source"]!="DEMO" or r["event"]!="ProcessSeen":count["unsupported_event"]+=1
            if type(r["product"]) is not int:count["invalid_product_id"]+=1
            elif products is not None and r["product"] not in products:count["orphan_product"]+=1
        else:
            marker_valid=marker_valid and marker_ok(r["product"],"DEMO ")
            # Exact name correspondence is only a hint, not an FK or stable key.
            if names is not None and isinstance(r["product"],str):
                n=names[r["product"]]
                if n==0:count["utility_name_unmatched"]+=1
                elif n>1:count["utility_name_ambiguous"]+=1
            if r["delta"] is not None and (type(r["delta"]) not in (int,float) or type(r["delta"]) is float and not isfinite(r["delta"])):count["delta_nonnumeric"]+=1
        if not marker_valid:count["invalid_markers"]+=1
        try:
            v=r["time"]
            if type(v) is datetime:stamp=v
            elif isinstance(v,str) and len(v)>=16 and v[10] in ("T"," "):stamp=datetime.fromisoformat(v)
            else:raise ValueError()
        except (ValueError,TypeError):
            count["invalid_timestamp"]+=1;continue
        if stamp.tzinfo is not None:
            count["offset_timestamp"]+=1;continue
        if not start<=stamp.date()<end:
            count["outside_window"]+=1;continue
        count["window_rows"]+=1
        days[stamp.date()]+=1
        if kind=="process" and marker_valid and type(r["product"]) is int:
            key=(stamp,r["product"],r["user"],r["device"])
            if key in observations:count["same_timestamp_observations"]+=1
            observations.add(key)
            bucket=(stamp.replace(minute=stamp.minute//5*5,second=0,microsecond=0),*key[1:])
            if bucket in buckets:count["repeated_presence_bucket"]+=1
            buckets.add(bucket)
        elif kind=="utility":
            # Scalar values are represented with types; no raw values leave the process.
            key=tuple((type(r[f]).__name__,str(r[f])) for f in FIELDS[kind])
            if key in observations:count["identical_utility_occurrences"]+=1
            observations.add(key)
    critical=("invalid_id","duplicate_id","invalid_markers","invalid_purchased","unsupported_event",
              "invalid_product_id","orphan_product","invalid_timestamp","offset_timestamp")
    blocked=any(count[k] for k in critical) or (kind!="utility" and not stable_key) or (kind=="process" and products is None)
    known={"catalog":("invalid_id","duplicate_id","invalid_markers","invalid_purchased"),
           "process":("invalid_id","duplicate_id","invalid_markers","unsupported_event","invalid_product_id","orphan_product",
                      "invalid_timestamp","offset_timestamp","outside_window","same_timestamp_observations","repeated_presence_bucket"),
           "utility":("invalid_markers","invalid_timestamp","offset_timestamp","outside_window",
                      "identical_utility_occurrences","delta_nonnumeric","utility_name_unmatched","utility_name_ambiguous")}[kind]
    result={"status":"BLOCKED" if blocked else "REVIEW","rows":len(rows),"nulls":{k:nulls[k] for k in FIELDS[kind]},
            "checks":{k:count[k] for k in known},"stable_identity_declared":stable_key if kind!="utility" else None,
            "declared_complete_source":False,"coverage":None}
    if kind=="process" and products is None:result["checks"]["orphan_product"]=None
    if kind=="utility" and names is None:
        result["checks"]["utility_name_unmatched"]=result["checks"]["utility_name_ambiguous"]=None
    if kind=="catalog":result["duplicate_name_occurrences"]=sum(v-1 for v in labels.values());result["window_rows"]=None
    else:
        result["window_rows"]=count["window_rows"]
        result["observed_day_counts"]=[{"day":(start+timedelta(days=i)).isoformat(),"rows":days[start+timedelta(days=i)]} for i in range((end-start).days)]
        result["days_without_observations"]=sum(x["rows"]==0 for x in result["observed_day_counts"])
        if kind=="utility":result.update(duration=None,identity="unconfirmed",exact_repeat_is_duplicate=False,
                                          catalog_name_match="hint_only" if names is not None else "NOT RUN")
        else:result["catalog_reference_check"]="local_snapshot" if products is not None else "NOT RUN"
    return result



def plan_batches(report,cap):
    """Advisory whole-day slices for the existing bounded lab reader/cache.
    Counts are from the current independent source snapshots, not a guarantee.
    """
    if type(cap) is not int or not 1<=cap<=100000:raise ContractError("invalid batch cap")
    result={"status":"NOT RUN","row_cap_per_source":cap,"batches":[],"oversized_days":[],
            "source_completeness":"unverified"}
    if report["status"]!="REVIEW":return result
    p=report["sources"]["process"]["observed_day_counts"]
    u=report["sources"]["utility"]["observed_day_counts"]
    oversized=[a["day"] for a,b in zip(p,u) if max(a["rows"],b["rows"])>cap]
    if oversized:
        result.update(status="BLOCKED",oversized_days=oversized)
        return result
    # Catalogue is re-read with every import and must fit the same per-table cap.
    if report["sources"]["catalog"]["rows"]>cap:
        result.update(status="BLOCKED",reason="catalogue_exceeds_batch_cap")
        return result
    start=None;pr=ur=0
    for a,b in zip(p,u):
        if start is not None and max(pr+a["rows"],ur+b["rows"])>cap:
            result["batches"].append({"start":start,"end_exclusive":a["day"],"process_rows":pr,"utility_rows":ur})
            start=None;pr=ur=0
        if start is None:start=a["day"]
        pr+=a["rows"];ur+=b["rows"]
    if start is not None:
        result["batches"].append({"start":start,"end_exclusive":report["end_exclusive"],"process_rows":pr,"utility_rows":ur})
    result["status"]="REVIEW"
    return result

def quality_report(profile,start,end,backend,*,limit=100000,batch_cap=10000,process_file=None,utility_file=None,
                   process_database=None,utility_database=None,user=None,port=5432,connector=open_lab):
    validate_mapping(profile);_bounds(start,end,limit)
    if backend=="sqlite":
        independent_files(process_file,utility_file)
    elif backend=="postgresql":
        for db in (process_database,utility_database):validate_target(db,user,port)
        if process_database==utility_database:raise ContractError("independent databases required")
    else:raise ContractError("unsupported backend")
    report={"scope":"synthetic-lab-quality","backend":backend,"start":start.isoformat(),"end_exclusive":end.isoformat(),
            "scan":"full_table_bounded","row_cap_per_table":limit,"production_ready":False,"sources":{}}
    rows={}
    def fail(kind,reason):
        report["sources"][kind]={"status":"BLOCKED","reason":reason,"rows":None,"coverage":None}
    def read_one(conn,kind):
        try:rows[kind]=_read_full(conn,profile,kind,backend,limit)
        except ContractError as e:fail(kind,"row_cap_exceeded" if str(e)=="quality_row_cap" else "metadata_or_read_failed")
        except Exception:fail(kind,"metadata_or_read_failed")
    for kinds,file,database in [(("catalog","process"),process_file,process_database),(("utility",),utility_file,utility_database)]:
        try:
            ctx=closing(_connect(file)) if backend=="sqlite" else connector(database,user,port)
            with ctx as conn:
                if backend=="postgresql":_identity(conn,database)
                for kind in kinds:read_one(conn,kind)
        except Exception:
            for kind in kinds:
                rows.pop(kind,None);fail(kind,"source_unavailable")
    products=names=None
    if "catalog" in rows:
        cat,stable=rows["catalog"]
        report["sources"]["catalog"]=_scan(cat,"catalog",stable,start,end)
        if report["sources"]["catalog"]["status"]!="BLOCKED":
            products={r["id"] for r in cat};names=Counter(r["name"] for r in cat)
    for kind in ("process","utility"):
        if kind in rows:
            data,key=rows[kind]
            report["sources"][kind]=_scan(data,kind,key,start,end,products,names)
    report["status"]="BLOCKED" if any(x["status"]=="BLOCKED" for x in report["sources"].values()) else "REVIEW"
    report["batch_plan"]=plan_batches(report,batch_cap)
    return report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--profile",type=Path,required=True);p.add_argument("--start",required=True);p.add_argument("--end",required=True)
    p.add_argument("--backend",choices=("sqlite","postgresql"),required=True);p.add_argument("--limit",type=int,default=100000);p.add_argument("--batch-cap",type=int,default=10000)
    p.add_argument("--process-file",type=Path);p.add_argument("--utility-file",type=Path)
    p.add_argument("--process-database");p.add_argument("--utility-database");p.add_argument("--user");p.add_argument("--port",type=int,default=5432)
    p.add_argument("--approved-local-lab",action="store_true")
    a=p.parse_args()
    try:
        if not a.approved_local_lab or a.profile.stat().st_size>65536:raise ContractError("explicit bounded local lab required")
        if (a.backend=="sqlite" and any((a.process_database,a.utility_database,a.user))
            or a.backend=="postgresql" and any((a.process_file,a.utility_file))):raise ContractError("mixed backends")
        report=quality_report(json.loads(a.profile.read_text(encoding="utf-8"),object_pairs_hook=_unique),date.fromisoformat(a.start),date.fromisoformat(a.end),a.backend,
              limit=a.limit,batch_cap=a.batch_cap,process_file=a.process_file,utility_file=a.utility_file,process_database=a.process_database,
              utility_database=a.utility_database,user=a.user,port=a.port)
        print(json.dumps(report,ensure_ascii=True,sort_keys=True))
        return 0 if report["status"]=="REVIEW" else 2
    except Exception:
        print('{"status":"BLOCKED","scope":"synthetic-lab-quality","production_ready":false}')
        return 2

if __name__=="__main__":raise SystemExit(main())
