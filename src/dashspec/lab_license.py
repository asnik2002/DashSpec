"""M08/M17/M18 synthetic license rehearsal; no process-to-license inference.
Read only the mapped catalog and entitlement table of a local SQLite or optional PostgreSQL lab.
Daily seat peaks, if supplied, must be a separately declared synthetic SESS-FLEX
fixture with explicit day coverage. No actual checkout reconstruction.
"""
from collections import defaultdict
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from fractions import Fraction
from math import ceil
from pathlib import Path
import argparse
import json
import sqlite3

from .agent_read import ident
from .core import ContractError
from .entitlements import PoolRevision,pool_snapshot
from .forecast import forecast_baseline
from .lab_snapshot import _connect,_read,validate_mapping,_marker

SEMANTICS="synthetic-per-app-concurrent-total-half-open-null-open"
MAX_PRODUCTS=500
MAX_SEATS=1000000000
MAX_ROWS=100000
MAX_SEAT_ROWS=200000
FIELDS={"id","product","capacity","valid_from","valid_to"}


def _date(value):
    try:
        if type(value) is date:return value
        if type(value) is datetime:
            if value.tzinfo is not None or value.time()!=datetime.min.time():raise ValueError()
            return value.date()
        if isinstance(value,str):
            d=date.fromisoformat(value) if len(value)==10 else _date(datetime.fromisoformat(value))
            if type(d) is date:return d
    except (ValueError,TypeError):pass
    raise ContractError("explicit synthetic calendar date required")


def _count(value,nullable=True):
    if value is None and nullable:return value
    if type(value) is not int or not 0<=value<=MAX_SEATS:raise ContractError("invalid seat count")
    return value


def _utc(day):
    return datetime.combine(day,datetime.min.time(),timezone.utc)


def validate_license_mapping(mapping):
    if not isinstance(mapping,dict) or set(mapping)!={"scope","semantics","table","columns"} or mapping["scope"]!="synthetic-lab-license" or mapping["semantics"]!=SEMANTICS:
        raise ContractError("explicit synthetic entitlement semantics required")
    ident(mapping["table"])
    cols=mapping["columns"]
    if not isinstance(cols,dict) or set(cols)!=FIELDS:raise ContractError("exact entitlement mapping required")
    for v in cols.values():ident(v)
    if len({x.casefold() for x in cols.values()})!=len(cols):raise ContractError("distinct physical columns required")


def read_sqlite_entitlements(lab_profile,license_mapping,process_file,as_of,limit=MAX_ROWS):
    validate_mapping(lab_profile);validate_license_mapping(license_mapping)
    if type(as_of) is not date or type(limit) is not int or not 1<=limit<=MAX_ROWS:raise ContractError("invalid read limit")
    with closing(_connect(process_file)) as db:
        catalog=_read(db,lab_profile,"catalog",as_of-timedelta(days=1),as_of,min(limit,MAX_PRODUCTS))
        m=license_mapping;c=m["columns"];table=ident(m["table"])
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? COLLATE BINARY",(m["table"],)).fetchone():
            raise ContractError("mapped entitlement table not found")
        info=db.execute("PRAGMA table_info("+table+")").fetchall()
        if not set(c.values())<={r["name"] for r in info} or [r["name"] for r in info if r["pk"]]!=[c["id"]]:
            raise ContractError("exact entitlement columns and stable key required")
        projection=", ".join(ident(c[k])+" AS "+ident(k) for k in sorted(FIELDS))
        rows=[dict(r) for r in db.execute("SELECT "+projection+" FROM "+table+" ORDER BY "+ident(c["id"])+" LIMIT ?",(limit+1,))]
        if len(rows)>limit:raise ContractError("entitlement row cap exceeded")
    return catalog,rows


def read_postgres_entitlements(lab_profile,license_mapping,database,user,port,as_of,limit=MAX_ROWS,connector=None):
    from .lab_postgres import validate_target,open_lab,_identity,_read,validate_table_mapping
    validate_mapping(lab_profile);validate_license_mapping(license_mapping)
    validate_target(database,user,port)
    if type(as_of) is not date or type(limit) is not int or not 1<=limit<=MAX_ROWS:raise ContractError("invalid read limit")
    m={"schema":lab_profile["catalog"]["schema"],"table":license_mapping["table"],"columns":license_mapping["columns"]}
    def q(name):ident(name);return '"'+name+'"'
    with (connector or open_lab)(database,user,port) as conn:
        _identity(conn,database)
        catalog=_read(conn,lab_profile,"catalog",as_of-timedelta(days=1),as_of,min(limit,MAX_PRODUCTS))
        c=m["columns"]
        validate_table_mapping(conn,m,c["id"])
        projection=", ".join(q(c[k])+" AS "+q(k) for k in sorted(FIELDS))
        sql="SELECT "+projection+" FROM "+q(m["schema"])+"."+q(m["table"])+" ORDER BY "+q(c["id"])+" LIMIT %s"
        rows=conn.execute(sql,(limit+1,)).fetchall()
        if len(rows)>limit:raise ContractError("entitlement row cap exceeded")
    return catalog,rows


def _prepare(catalog,entitlements):
    if len(catalog)>MAX_PRODUCTS or len(entitlements)>MAX_ROWS:raise ContractError("bounded fixture required")
    apps={}
    for row in catalog:
        key=row["id"]
        if type(key) is not int or abs(key)>9007199254740991 or key in apps:raise ContractError("invalid product identity")
        name=_marker(row["name"],"DEMO ")
        if len(name)>200:raise ContractError("invalid product label")
        apps[key]={"product_id":key,"name":name,"catalog_purchased":_count(row["purchased"])}
    grouped=defaultdict(list);seen=set()
    for r in entitlements:
        key=r["id"]
        if type(key) is not int or key in seen or type(r["product"]) is not int or r["product"] not in apps:
            raise ContractError("invalid entitlement identity or product link")
        seen.add(key);start=_date(r["valid_from"]);end=None if r["valid_to"] is None else _date(r["valid_to"])
        if end is not None and end<=start:raise ContractError("invalid effective interval")
        grouped[r["product"]].append((key,start,end,_count(r["capacity"])))
    return apps,grouped


def _effective(rows,day,as_of,product):
    active=[r for r in rows if r[1]<=day and (r[2] is None or day<r[2])]
    if not active:return "not_confirmed",None,None
    # Multiple active rows cannot be summed or guessed to be revisions.
    if len(active)!=1:return "ambiguous",None,None
    key,start,end,capacity=active[0]
    # datetime.max is an internal synthetic open-end sentinel only, never exported as an expiry.
    revision=PoolRevision("fixture-org","fixture-vendor",str(product),f"fixture-entitlement-{key}",
                          "floating","concurrent_seat",(str(product),),capacity,None,
                          _utc(start),_utc(end) if end else datetime.max.replace(tzinfo=timezone.utc),
                          _utc(as_of),1)
    current=pool_snapshot([revision],organization="fixture-org",at=_utc(day),as_of=_utc(as_of))[0]
    return current["status"],current["capacity"],end


def _daily(document,apps,as_of):
    if document is None:return {}
    if (not isinstance(document,dict) or set(document)!={"scope","data_mode","source_id","channel_id","unit","rows"} or
        document["scope"]!="synthetic-lab-seat-daily" or document["data_mode"]!="fixture" or
        document["source_id"]!="SRC-SESS" or document["channel_id"]!="SESS-FLEX" or
        document["unit"]!="concurrent_seat" or not isinstance(document["rows"],list) or len(document["rows"])>MAX_SEAT_ROWS):
        raise ContractError("separate synthetic SESS-FLEX daily seat fixture required")
    grouped=defaultdict(list);seen={}
    for r in document["rows"]:
        if not isinstance(r,dict) or set(r)!={"product_id","day","recorded_day","revision","peak","coverage","day_status"}:raise ContractError("invalid seat evidence")
        key=r["product_id"];day=_date(r["day"]);recorded=_date(r["recorded_day"]);rev=r["revision"]
        if type(key) is not int or key not in apps or type(rev) is not int or rev<1 or recorded<=day:
            raise ContractError("invalid seat identity or chronology")
        peak=_count(r["peak"])
        coverage=r["coverage"]
        if type(coverage) not in (int,float) or not 0<=coverage<=1 or r["day_status"] not in ("closed","corrected","incomplete","provisional"):
            raise ContractError("invalid seat coverage")
        valid=coverage==1 and r["day_status"] in ("closed","corrected") and peak is not None
        normalized={"data_mode":"fixture","series_key":str(key),"day":day,"recorded_day":recorded,"revision":rev,
                    "value":peak if valid else None,"day_status":r["day_status"]}
        identity=(key,day,rev)
        if identity in seen and seen[identity]!=(normalized,coverage,peak):raise ContractError("conflicting seat revision")
        if identity in seen:continue
        seen[identity]=(normalized,coverage,peak)
        if as_of-timedelta(days=365)<=day<as_of and recorded<=as_of:grouped[key].append(normalized)
    return grouped


def _summarize(app,entitlements,rows,as_of):
    product=app["product_id"]
    status,capacity,expiry=_effective(entitlements,as_of,as_of,product)
    current={**app,"entitlement_status":status,"effective_capacity":capacity,
             "valid_to":expiry.isoformat() if expiry else None,
             "days_to_expiry":(expiry-as_of).days if expiry else None,
             "catalog_mismatch":capacity is not None and app["catalog_purchased"] is not None and capacity!=app["catalog_purchased"],
             "support_due":None}
    visible={}
    for r in rows:
        old=visible.get(r["day"])
        if old is None or r["revision"]>old["revision"]:visible[r["day"]]=r
    known={day:r["value"] for day,r in visible.items() if r["value"] is not None}
    annual_days=[as_of-timedelta(days=i) for i in range(365,0,-1)]
    recent_days=annual_days[-183:]
    year_complete=all(d in known for d in annual_days)
    recent_complete=all(d in known for d in recent_days)
    annual_peak=max(known.values()) if year_complete else None
    observed_peak=max(known.values(),default=None)
    recent_peak=max(known[d] for d in recent_days) if recent_complete else None
    saturations=None;mean_load=None
    if year_complete:
        caps=[_effective(entitlements,d,as_of,product)[1] for d in annual_days]
        if all(c is not None and c>0 for c in caps):
            saturations=sum(known[d]>=c for d,c in zip(annual_days,caps))
            mean_load=round(float(sum((Fraction(known[d],c) for d,c in zip(annual_days,caps)),Fraction())/365)*100,2)
    baseline=None;mae=None;rmse=None;upper=None;trend=None;scenario=None;buffer=False;bound_exceeded=False
    if recent_complete:
        recent=[r for r in rows if r["day"]>=recent_days[0]]
        f=forecast_baseline(recent,as_of=as_of,horizon=30,holdout=14,season=7,method="seasonal",minimum_train=28,series_key=str(product))
        if f["status"]=="fixture_baseline":
            baseline=max(p["value"] for p in f["predictions"]);upper=max(p["upper"] for p in f["predictions"]);mae=f["mae"];rmse=f["rmse"]
            first=sum(known[d] for d in recent_days[:30]);last=sum(known[d] for d in recent_days[-30:])
            ratio=Fraction(last,first) if first else Fraction(1) if last==0 else None
            if ratio is not None:
                trend=round(float(ratio),4)
                if annual_peak is not None and saturations is not None:
                    scenario=max(annual_peak,ceil(baseline*max(Fraction(1),ratio)))
                    if saturations>=2:scenario=ceil(Fraction(scenario*105,100));buffer=True
                    if scenario>MAX_SEATS:scenario=None;buffer=False;bound_exceeded=True
    return {**current,"days_known_365":len(known),"days_known_183":sum(d in known for d in recent_days),
            "observed_peak":observed_peak,"annual_peak":annual_peak,"half_year_peak":recent_peak,
            "mean_daily_peak_load_pct":mean_load,"saturation_days":saturations,"baseline_peak_30":baseline,
            "baseline_upper_30":upper,"forecast_mae":mae,"forecast_rmse":rmse,"trend_ratio_30_183":trend,
            "scenario_required":scenario,"buffer_5pct":buffer,
            "gap_annual":max(0,annual_peak-capacity) if annual_peak is not None and capacity is not None else None,
            "gap_scenario":max(0,scenario-capacity) if scenario is not None and capacity is not None else None,
            "headroom_annual":max(0,capacity-annual_peak) if annual_peak is not None and capacity is not None else None,
            "forecast_status":"scenario_bound_exceeded" if bound_exceeded else "synthetic_scenario" if scenario is not None and capacity is not None else
              "baseline_only" if baseline is not None else "insufficient_evidence"}


def license_report(catalog,entitlements,as_of,seat_daily=None):
    if type(as_of) is not date or not date(1901,1,1)<=as_of<=date(9998,12,1):raise ContractError("invalid as-of date")
    apps,grouped=_prepare(catalog,entitlements)
    daily=_daily(seat_daily,apps,as_of)
    rows=[_summarize(app,grouped[key],daily.get(key,[]),as_of) for key,app in sorted(apps.items())]
    return {"scope":"synthetic-lab-license-report","data_mode":"fixture","production_ready":False,
            "as_of":as_of.isoformat(),"seat_source":"SESS-FLEX" if seat_daily is not None else None,
            "rows":rows,"limitations":["synthetic per-application pool assumption","no shared pool or contract confirmation",
             "raw process observations and checkout events not used as seat peaks","support rights unknown",
             "scenario only; no automated purchasing or rights changes"]}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ("profile","license-mapping","report-out"):p.add_argument("--"+arg,type=Path,required=True)
    p.add_argument("--backend",choices=("sqlite","postgresql"),default="sqlite")
    p.add_argument("--process-file",type=Path);p.add_argument("--database");p.add_argument("--user");p.add_argument("--port",type=int,default=5432)
    p.add_argument("--as-of",required=True);p.add_argument("--seat-daily",type=Path)
    p.add_argument("--approved-local-lab",action="store_true")
    a=p.parse_args()
    try:
        if not a.approved_local_lab:raise ContractError("explicit synthetic permission required")
        root=Path(__file__).resolve().parents[2];out=a.report_out.resolve()
        if out.exists() or a.report_out.is_symlink() or out==root or root in out.parents:raise ContractError("new local output required")
        def load(path,limit):
            if path.stat().st_size>limit:raise ContractError("file too large")
            return json.loads(path.read_text(encoding="utf-8"))
        as_of=_date(a.as_of)
        profile,mapping=load(a.profile,65536),load(a.license_mapping,65536)
        if a.backend=="sqlite":
            if not a.process_file or a.database or a.user:raise ContractError("explicit SQLite source required")
            catalog,entitlements=read_sqlite_entitlements(profile,mapping,a.process_file,as_of)
        else:
            if a.process_file:raise ContractError("mixed backends")
            catalog,entitlements=read_postgres_entitlements(profile,mapping,a.database,a.user,a.port,as_of)
        report=license_report(catalog,entitlements,as_of,load(a.seat_daily,64*1024*1024) if a.seat_daily else None)
        with out.open("x",encoding="utf-8") as f:json.dump(report,f,ensure_ascii=False,allow_nan=False,separators=(",",":"))
        print(json.dumps({"status":"PASS","scope":"synthetic-lab","products":len(report["rows"]),"production_ready":False}))
    except Exception:
        p.exit(2,"BLOCKED: local entitlement mapping, evidence or output failed; production NOT RUN.\n")


if __name__=="__main__":main()
