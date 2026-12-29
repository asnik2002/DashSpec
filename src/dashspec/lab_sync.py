"""M05/M06 synthetic lab only: persistent bounded overlap rehearsal.

No production sync, no SQL Server execution, no source writes. The local cache
holds at most 31 days, not an authoritative history or modification watermark.
"""
from collections import Counter
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
import argparse
import json
import os
import sqlite3
import time

from .core import ContractError
from .lab_snapshot import _bounds, _stamp, validate_mapping, normalize_snapshot, read_sqlite_rows

APP_ID=0x44534c42
VERSION=1
MAX_BYTES=64*1024*1024


def _json(value):
    return json.dumps(value,ensure_ascii=True,sort_keys=True,separators=(",",":"),allow_nan=False)


def _digest(value):
    return sha256(_json(value).encode("ascii")).hexdigest()


def binding(profile,source):
    """Hash a private source identity and exact profile; never log their values."""
    validate_mapping(profile)
    return _digest([profile,source])


def _days(start,end):
    return [(start+timedelta(days=i)).isoformat() for i in range((end-start).days)]


def _time_rows(rows,start,end):
    out=[]
    for row in rows:
        stamp=_stamp(row["time"],start,end)
        # Driver-dependent formatting is normalized before comparing revisions.
        out.append(dict(row,time=stamp.isoformat(timespec="microseconds")))
    return out


def _process_map(rows):
    out={}
    for r in rows:
        if type(r["id"]) is not int or r["id"] in out:
            raise ContractError("duplicate stable key across retained windows; reread wider interval")
        out[r["id"]]=_digest(r)
    return out


def _multiset(rows):
    return Counter(_digest(row) for row in rows)


def _reconcile(old,catalog,process,utility,start,end,refresh,limit,stamp):
    p=_time_rows(process,refresh,end)
    u=_time_rows(utility,refresh,end)
    # Validate the entire latest read before importing; source row cap cannot be
    # treated as a complete snapshot and absence is not a confirmed deletion.
    normalize_snapshot(catalog,p,u,refresh,end)
    if old:
        old_end=old["end"]
        prior_p=[r for r in old["process"] if refresh.isoformat()<=r["time"][:10]<old_end]
        prior_u=[r for r in old["utility"] if refresh.isoformat()<=r["time"][:10]<old_end]
        # Retained history only; the refresh replaces corresponding date ranges.
        kept_p=[r for r in old["process"] if start.isoformat()<=r["time"][:10]<refresh.isoformat()]
        kept_u=[r for r in old["utility"] if start.isoformat()<=r["time"][:10]<refresh.isoformat()]
    else:
        prior_p=prior_u=kept_p=kept_u=[]
    # Compare the overlap only, distinguish new days from late arrivals.
    cutoff=old["end"] if old else refresh.isoformat()
    old_map=_process_map(prior_p)
    new_map=_process_map(p)
    late_ids={r["id"] for r in p if r["time"][:10]<cutoff}
    old_u=_multiset(prior_u);new_u=_multiset([r for r in u if r["time"][:10]<cutoff])
    combined_p=kept_p+p;combined_u=kept_u+u
    _process_map(combined_p)  # crossing beyond reread window => fail closed
    if max(len(combined_p),len(combined_u),len(catalog))>limit:
        raise ContractError("retained cache row cap exceeded")
    # Stable ordering makes repeat reads idempotent in content.
    combined_p.sort(key=lambda r:(r["time"],r["id"]))
    combined_u.sort(key=lambda r:(r["time"],_digest(r)))
    catalog=sorted(catalog,key=lambda r:r["id"])
    fixture,summary=normalize_snapshot(catalog,combined_p,combined_u,start,end)
    stats={"reread_days":(end-refresh).days,"new_days":(end-max(refresh,date.fromisoformat(cutoff))).days,
           "late_process_rows":len(late_ids-old_map.keys()),
           "changed_process_rows":sum(old_map[k]!=new_map[k] for k in old_map.keys()&new_map.keys()),
           "absent_process_rows":len(old_map.keys()-new_map.keys()),
           "utility_overlap_added_occurrences":sum((new_u-old_u).values()),
           "utility_overlap_absent_occurrences":sum((old_u-new_u).values()),
           "retained_process_rows":len(combined_p),"retained_utility_rows":len(combined_u),
           "catalog_changed":bool(old and old["catalog"]!=catalog)}
    state={"start":start.isoformat(),"end":end.isoformat(),"catalog":catalog,"process":combined_p,
           "utility":combined_u,"last_success":stamp,"covered_days":_days(start,end)}
    return state,fixture,summary,stats


def _open(path,*,new_only=False):
    path=Path(path)
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ContractError("local cache must be a regular file")
    if new_only or not path.exists():
        fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        os.close(fd)
        db=sqlite3.connect(path,timeout=5)
        try:
            db.executescript(f"""
            BEGIN IMMEDIATE; PRAGMA application_id={APP_ID}; PRAGMA user_version={VERSION};
            CREATE TABLE snapshot_state(id INTEGER PRIMARY KEY CHECK(id=1),binding TEXT NOT NULL,payload TEXT NOT NULL);
            CREATE TABLE attempts(id INTEGER PRIMARY KEY,time_utc TEXT NOT NULL,status TEXT NOT NULL,details TEXT NOT NULL);
            COMMIT;""")
            return db
        except Exception:
            db.close()
            raise
    db=sqlite3.connect(path,timeout=5)
    try:
        if db.execute("PRAGMA application_id").fetchone()[0]!=APP_ID or db.execute("PRAGMA user_version").fetchone()[0]!=VERSION:
            raise ContractError("not a DashSpec synthetic cache")
        return db
    except Exception:
        db.close()
        raise


def _attempt(db,stamp,status,details):
    db.execute("INSERT INTO attempts(time_utc,status,details) VALUES(?,?,?)",(stamp,status,_json(details)))
    db.execute("DELETE FROM attempts WHERE id NOT IN (SELECT id FROM attempts ORDER BY id DESC LIMIT 100)")


def _load(db,identity):
    row=db.execute("SELECT binding,payload FROM snapshot_state WHERE id=1").fetchone()
    if not row:return None
    if row[0]!=identity or len(row[1])>MAX_BYTES:
        raise ContractError("different source/profile or oversized cache")
    state=json.loads(row[1])
    start,end=date.fromisoformat(state["start"]),date.fromisoformat(state["end"])
    _bounds(start,end,100000)
    if state["covered_days"]!=_days(start,end) or any(len(state[k])>100000 for k in ("catalog","process","utility")):
        raise ContractError("incomplete retained interval")
    return state


def _transient(error):
    # Retry only explicitly recognized temporary local-source errors.
    code=getattr(error,"sqlite_errorcode",None)
    return ((isinstance(code,int) and (code&255) in (sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED))
            or getattr(error,"sqlstate",None) in ("08006","08001","57P03"))


def refresh_cache(path,identity,reader,start,end,*,overlap=7,limit=100000,retries=0,sleep=time.sleep):
    _bounds(start,end,limit)
    if type(overlap) is not int or not 1<=overlap<=31 or type(retries) is not int or not 0<=retries<=2:
        raise ContractError("bounded overlap and retry policy required")
    stamp=lambda:datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00","Z")
    with closing(_open(path)) as db:
        db.execute("BEGIN IMMEDIATE")
        old=_load(db,identity)
        if old:
            previous_start,previous_end=date.fromisoformat(old["start"]),date.fromisoformat(old["end"])
            if start<previous_start or end<previous_end or start>previous_end:
                raise ContractError("nonmonotonic or gapped window; use a separate lab cache")
            refresh=max(start,previous_end-timedelta(days=overlap))
        else: refresh=start
        try:
            for attempt in range(retries+1):
                try: catalog,p,u=reader(refresh,end,limit);break
                except Exception as exc:
                    if attempt>=retries or not _transient(exc):raise
                    sleep(2**attempt)
            state,fixture,summary,stats=_reconcile(old,catalog,p,u,start,end,refresh,limit,stamp())
            payload=_json(state)
            if len(payload)>MAX_BYTES:raise ContractError("cache byte cap exceeded")
            db.execute("INSERT INTO snapshot_state VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
                       (identity,payload))
            info={**stats,"read_attempts":attempt+1,"checkpoint":end.isoformat(),
                  "first_day":start.isoformat(),"last_success":state["last_success"],
                  "scope":"synthetic-lab","production_ready":False}
            _attempt(db,state["last_success"],"completed",info);db.commit()
            return fixture,summary,info
        except Exception as exc:
            db.rollback()
            # Failure record is separate from published state; contains no identifiers/errors.
            with db:
                _attempt(db,stamp(),"failed",{"category":"temporary_source" if _transient(exc) else "read_or_validation_failed"})
            raise


def status(path,identity):
    if not Path(path).is_file():raise ContractError("cache not initialized")
    with closing(_open(path)) as db:
        db.execute("BEGIN")
        state=_load(db,identity)
        latest=db.execute("SELECT time_utc,status,details FROM attempts ORDER BY id DESC LIMIT 1").fetchone()
        if not state:
            return {"scope":"synthetic-lab","checkpoint":None,"last_success":None,
                    "last_attempt":latest[1] if latest else None,"production_ready":False}
        return {"scope":"synthetic-lab","checkpoint":state["end"],"first_day":state["start"],
                "last_success":state["last_success"],"last_attempt":latest[1] if latest else None,
                "last_attempt_at":latest[0] if latest else None,
                "covered_days":len(state["covered_days"]),"retained_process_rows":len(state["process"]),
                "retained_utility_rows":len(state["utility"]),"last_process_event_utc":
                (max(r["time"] for r in state["process"])+"Z") if state["process"] else None,
                "utility_time_zone":"unconfirmed","production_ready":False,
                "source_completeness":"unverified","source_lag_seconds":None,
                "last_error_category":json.loads(latest[2]).get("category") if latest and latest[1]=="failed" else None}


def export_cache(path,identity):
    if not Path(path).is_file():raise ContractError("cache not initialized")
    with closing(_open(path)) as db:
        db.execute("BEGIN")
        state=_load(db,identity)
        if state is None:raise ContractError("no complete snapshot")
        return normalize_snapshot(state["catalog"],state["process"],state["utility"],
                                  date.fromisoformat(state["start"]),date.fromisoformat(state["end"]))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=("sync","status","export"))
    p.add_argument("--backend",choices=("sqlite","postgresql"),default="sqlite")
    for arg in ("profile","cache"):p.add_argument("--"+arg,required=True,type=Path)
    for arg in ("process-file","utility-file"):p.add_argument("--"+arg,type=Path)
    for arg in ("process-database","utility-database","user","start","end"):p.add_argument("--"+arg)
    p.add_argument("--port",type=int,default=5432)
    p.add_argument("--overlap",type=int,default=7)
    p.add_argument("--limit",type=int,default=100000)
    p.add_argument("--retries",type=int,default=0)
    p.add_argument("--fixture-out",type=Path)
    p.add_argument("--summary-out",type=Path)
    p.add_argument("--approved-local-lab",action="store_true")
    a=p.parse_args()
    try:
        root=Path(__file__).resolve().parents[2]
        if a.cache.is_symlink() or a.profile.stat().st_size>65536:raise ContractError("invalid local file")
        cache=a.cache.resolve();profile_path=a.profile.resolve()
        def outside(path):return path!=root and root not in path.parents
        if not outside(cache) or cache==profile_path or (cache.exists() and os.path.samefile(cache,profile_path)):
            raise ContractError("independent local cache outside repository required")
        profile=json.loads(profile_path.read_text(encoding="utf-8"))
        protected=[cache,profile_path]
        if a.backend=="sqlite":
            if not a.process_file or not a.utility_file or any((a.process_database,a.utility_database,a.user)):
                raise ContractError("two explicit SQLite sources required")
            sources=[a.process_file.resolve(),a.utility_file.resolve()]
            if len(set(protected+sources))!=4 or any(cache.exists() and x.exists() and os.path.samefile(cache,x) for x in sources):
                raise ContractError("cache and source files must be independent")
            protected+=sources
            identity=binding(profile,["sqlite",*map(str,sources)])
            reader=lambda lo,hi,limit:read_sqlite_rows(profile,*sources,lo,hi,limit)
        else:
            if a.process_file or a.utility_file:raise ContractError("mixed backend")
            from .lab_postgres import read_postgres_rows,validate_target
            for name in (a.process_database,a.utility_database):validate_target(name,a.user,a.port)
            if a.process_database==a.utility_database:raise ContractError("independent databases required")
            identity=binding(profile,["postgresql",a.process_database,a.utility_database,a.user,a.port])
            reader=lambda lo,hi,limit:read_postgres_rows(profile,a.process_database,a.utility_database,a.user,a.port,lo,hi,limit)
        if a.action=="sync":
            if not a.approved_local_lab or not a.start or not a.end or a.fixture_out or a.summary_out:
                raise ContractError("explicit lab permission and window required")
            _,_,info=refresh_cache(cache,identity,reader,date.fromisoformat(a.start),date.fromisoformat(a.end),
                                   overlap=a.overlap,limit=a.limit,retries=a.retries)
            print(_json({"status":"PASS",**info}))
        elif a.action=="status":
            print(_json(status(cache,identity)))
        else:
            if not a.fixture_out or not a.summary_out:raise ContractError("new export paths required")
            outputs=[a.fixture_out.resolve(),a.summary_out.resolve()]
            if len(set(protected+outputs))!=len(protected)+2 or any(x.exists() or not outside(x) for x in outputs):
                raise ContractError("new export paths outside repository required")
            fixture,summary=export_cache(cache,identity)
            for path,data in zip(outputs,(fixture,summary)):
                with path.open("x",encoding="utf-8") as target:target.write(_json(data))
            print("PASS: synthetic cache export; production NOT RUN")
    except Exception:
        p.exit(2,"BLOCKED: local lab synchronization, cache or output failed. Check local status; production NOT RUN.\n")


if __name__=="__main__":
    main()
