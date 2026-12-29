"""Restartable whole-day batch executor for the existing synthetic lab cache.

One local SQLite transaction publishes the lab_sync snapshot and the queue
checkpoint together. Never writes to source databases or enables production.
"""
from contextlib import closing,contextmanager
from datetime import date,datetime,timezone
from pathlib import Path
import argparse
import json
import os
import sqlite3
import time

from .core import ContractError
from .lab_snapshot import _bounds,normalize_snapshot,read_sqlite_rows
from .lab_sync import _json,_digest,_load,_reconcile,_transient,binding,MAX_BYTES,_open as _open_overlap,_attempt as _overlap_attempt
from .lab_quality import quality_report,plan_batches
from .lab_compat import independent_files
from .pilot_profile import _path,_unique

APP_ID=0x44534251
MAX_ATTEMPTS=3
MAX_QUEUE_BYTES=131072
SCHEMA_QUEUE="CREATE TABLE batch_queue(id INTEGER PRIMARY KEY CHECK(id=1),binding TEXT NOT NULL,plan TEXT NOT NULL,plan_hash TEXT NOT NULL,progress TEXT NOT NULL)"
SCHEMA_CACHE="CREATE TABLE snapshot_state(id INTEGER PRIMARY KEY CHECK(id=1),binding TEXT NOT NULL,payload TEXT NOT NULL)"
ERRORS={"temporary_source","source_read_failed","plan_count_changed","catalog_changed","validation_failed","cache_byte_cap"}


def _stamp():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00","Z")


def _number(n,lo,hi):
    return type(n) is int and lo<=n<=hi


def _date(v):
    d=date.fromisoformat(v)
    if d.isoformat()!=v:raise ContractError("noncanonical batch date")
    return d


def _validate_plan(plan):
    if not isinstance(plan,dict) or set(plan)!={"start","end","read_limit","retained_limit","catalog_rows","batches"}:
        raise ContractError("invalid batch plan")
    start,end=_date(plan["start"]),_date(plan["end"])
    _bounds(start,end,plan["retained_limit"])
    cap=plan["read_limit"];batches=plan["batches"]
    if not _number(cap,1,100000) or not _number(plan["catalog_rows"],0,min(cap,plan["retained_limit"])) or not isinstance(batches,list) or not 1<=len(batches)<=31:
        raise ContractError("invalid plan limits")
    previous=start
    for b in batches:
        if not isinstance(b,dict) or set(b)!={"start","end_exclusive","process_rows","utility_rows"}:raise ContractError("invalid batch")
        lo,hi=_date(b["start"]),_date(b["end_exclusive"])
        if lo!=previous or not lo<hi<=end or not all(_number(b[k],0,cap) for k in ("process_rows","utility_rows")):raise ContractError("noncontiguous batch or count")
        previous=hi
    if previous!=end or max(sum(b[k] for b in batches) for k in ("process_rows","utility_rows"))>plan["retained_limit"]:
        raise ContractError("incomplete plan or retained row cap")
    return plan


def make_plan(quality,retained_limit=100000):
    # Recompute the advisory slices; never accept a pre-existing executable plan.
    if quality.get("scope")!="synthetic-lab-quality" or quality.get("status")!="REVIEW" or quality.get("production_ready") is not False or quality.get("scan")!="full_table_bounded":
        raise ContractError("fresh bounded local quality review required")
    original=quality.get("batch_plan",{})
    if original.get("status")!="REVIEW":raise ContractError("batch planning blocked")
    regenerated=plan_batches(quality,original["row_cap_per_source"])
    if regenerated!=original:raise ContractError("inconsistent batch estimates")
    return _validate_plan({"start":quality["start"],"end":quality["end_exclusive"],"read_limit":original["row_cap_per_source"],
                           "retained_limit":retained_limit,"catalog_rows":quality["sources"]["catalog"]["rows"],
                           "batches":original["batches"]})


def _check_path(path):
    p=Path(path)
    if p.is_symlink() or getattr(p,"is_junction",lambda:False)() or (p.exists() and not p.is_file()):
        raise ContractError("regular private queue file required")
    if p.exists() and os.name=="posix" and p.stat().st_mode&0o077:raise ContractError("private queue permissions required")
    for suffix in ("-journal","-wal","-shm"):
        side=Path(str(p)+suffix)
        if side.is_symlink() or getattr(side,"is_junction",lambda:False)():raise ContractError("linked queue sidecar")
    return p


def create_queue(path,identity,quality,retained_limit=100000):
    plan=make_plan(quality,retained_limit)
    p=_check_path(path)
    # Never upgrade/overwrite an existing v1 overlap cache or another queue.
    fd=os.open(p,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.close(fd)
    progress={"tasks":[{"status":"pending","attempts":0} for _ in plan["batches"]],
              "events":[],"state_hash":None}
    with closing(sqlite3.connect(p,timeout=5)) as db:
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("PRAGMA application_id="+str(APP_ID));db.execute("PRAGMA user_version=1")
            db.execute(SCHEMA_QUEUE);db.execute(SCHEMA_CACHE)
            db.execute("INSERT INTO batch_queue VALUES(1,?,?,?,?)",(identity,_json(plan),_digest(plan),_json(progress)))
    return queue_status(path,identity)


@contextmanager
def _open(path,write=False):
    p=_check_path(path)
    with closing(sqlite3.connect(p.resolve().as_uri()+"?mode="+("rw" if write else "ro"),uri=True,timeout=5)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        if not write:db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        if (db.execute("PRAGMA application_id").fetchone()[0]!=APP_ID or db.execute("PRAGMA user_version").fetchone()[0]!=1
            or set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").fetchall())
            !={("table","batch_queue",SCHEMA_QUEUE),("table","snapshot_state",SCHEMA_CACHE)}):
            raise ContractError("not a synthetic batch queue")
        try:
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise


def _read_queue(db,identity):
    raw=db.execute("SELECT binding,plan,plan_hash,progress FROM batch_queue WHERE id=1").fetchone()
    if not raw or raw[0]!=identity or max(len(raw[1]),len(raw[3]))>MAX_QUEUE_BYTES:raise ContractError("queue identity or size")
    plan=_validate_plan(json.loads(raw[1],object_pairs_hook=_unique))
    if raw[2]!=_digest(plan):raise ContractError("plan integrity")
    progress=json.loads(raw[3],object_pairs_hook=_unique)
    if not isinstance(progress,dict) or set(progress)!={"tasks","events","state_hash"}:raise ContractError("invalid progress")
    tasks,events=progress["tasks"],progress["events"]
    if not isinstance(tasks,list) or len(tasks)!=len(plan["batches"]) or not isinstance(events,list) or len(events)>31*MAX_ATTEMPTS:
        raise ContractError("invalid progress length")
    done=0;incomplete=False
    for task in tasks:
        if not isinstance(task,dict) or set(task)!={"status","attempts"} or task["status"] not in ("done","pending","failed") or not _number(task["attempts"],0,MAX_ATTEMPTS):
            raise ContractError("invalid task state")
        if task["status"]=="done":
            if incomplete or task["attempts"]==0:raise ContractError("noncontiguous checkpoint")
            done+=1
        else:
            if incomplete and (task["status"]!="pending" or task["attempts"]!=0):raise ContractError("out of order attempts")
            if (task["status"]=="pending")!=(task["attempts"]==0):raise ContractError("invalid task attempts")
            incomplete=True
    seen=[[] for _ in tasks]
    for event in events:
        if (not isinstance(event,dict) or set(event)!={"index","status","elapsed_ms","error","at"} or not _number(event["index"],0,len(tasks)-1)
            or event["status"] not in ("done","failed") or not _number(event["elapsed_ms"],0,86400000)
            or (event["error"] is not None if event["status"]=="done" else event["error"] not in ERRORS)):
            raise ContractError("invalid attempt event")
        if not isinstance(event["at"],str) or not event["at"].endswith("Z"):raise ContractError("invalid attempt time")
        datetime.fromisoformat(event["at"])
        if seen[event["index"]] and seen[event["index"]][-1]!="failed":raise ContractError("attempt after completion")
        if event["index"] and (not seen[event["index"]-1] or seen[event["index"]-1][-1]!="done"):raise ContractError("attempt ordering")
        seen[event["index"]].append(event["status"])
    for task,history in zip(tasks,seen):
        if task["attempts"]!=len(history) or task["status"]!=(history[-1] if history else "pending"):raise ContractError("attempt/task mismatch")
    state=_load(db,identity)
    if done==0:
        if state is not None or progress["state_hash"] is not None:raise ContractError("unexpected checkpoint")
    else:
        expected=plan["batches"][:done]
        if (state is None or state["start"]!=plan["start"] or state["end"]!=expected[-1]["end_exclusive"]
            or len(state["catalog"])!=plan["catalog_rows"] or len(state["process"])!=sum(b["process_rows"] for b in expected)
            or len(state["utility"])!=sum(b["utility_rows"] for b in expected) or progress["state_hash"]!=_digest(state)):
            raise ContractError("checkpoint integrity")
    return plan,progress,state,done


def _status(plan,progress,state,done):
    tasks=progress["tasks"];batches=plan["batches"];events=progress["events"]
    completed=done==len(tasks)
    last=events[-1] if events else None
    phase="COMPLETE" if completed else "BLOCKED" if tasks[done]["status"]=="failed" else "PAUSED" if done else "READY"
    p=sum(b["process_rows"] for b in batches[:done]);u=sum(b["utility_rows"] for b in batches[:done])
    ms=sum(e["elapsed_ms"] for e in events if e["status"]=="done")
    return {"scope":"synthetic-lab-batch","production_ready":False,"status":phase,
            "start":plan["start"],"end_exclusive":plan["end"],"checkpoint":state["end"] if state else None,
            "batches_total":len(tasks),"batches_completed":done,"read_limit":plan["read_limit"],"retained_limit":plan["retained_limit"],
            "process_rows":p,"utility_rows":u,"expected_process_rows":sum(b["process_rows"] for b in batches),
            "expected_utility_rows":sum(b["utility_rows"] for b in batches),"elapsed_committed_ms":ms,
            "committed_rows_per_second":round((p+u)*1000/ms,2) if ms else None,
            "last_attempt":last["status"] if last else None,"last_error_category":last["error"] if last else None,
            "last_attempt_at":last["at"] if last else None,"source_completeness":"unverified",
            "tasks":[{**b,**t} for b,t in zip(batches,tasks)]}


def queue_status(path,identity):
    with _open(path) as db:return _status(*_read_queue(db,identity))


def run_next(path,identity,reader,*,retry_failed=False):
    # Write lock spans the source read and the atomic queue/cache commit.
    # If the process is killed, uncommitted changes disappear and the same slice is next.
    with _open(path,write=True) as db:
        plan,progress,old,done=_read_queue(db,identity)
        if done==len(plan["batches"]):return _status(plan,progress,old,done)
        task=progress["tasks"][done];batch=plan["batches"][done]
        if task["status"]=="failed" and (not retry_failed or task["attempts"]>=MAX_ATTEMPTS):
            return _status(plan,progress,old,done)
        start,end=_date(batch["start"]),_date(batch["end_exclusive"])
        timer=time.monotonic();category="source_read_failed";state=old
        db.execute("SAVEPOINT batch_attempt")
        try:
            catalog,p,u=reader(start,end,plan["read_limit"])
            category="plan_count_changed"
            if (len(catalog)!=plan["catalog_rows"] or len(p)!=batch["process_rows"] or len(u)!=batch["utility_rows"]):
                raise ContractError("observed source size differs from plan")
            category="catalog_changed"
            if old and sorted(catalog,key=lambda r:r["id"])!=old["catalog"]:
                raise ContractError("catalog changed during initial load")
            category="validation_failed"
            state,_,_,_=_reconcile(old,catalog,p,u,_date(plan["start"]),end,start,plan["retained_limit"],_stamp())
            payload=_json(state)
            category="cache_byte_cap"
            if len(payload)>MAX_BYTES:raise ContractError("cache cap")
            db.execute("INSERT INTO snapshot_state VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
                       (identity,payload))
            db.execute("RELEASE batch_attempt")
        except Exception as exc:
            db.execute("ROLLBACK TO batch_attempt");db.execute("RELEASE batch_attempt")
            state=old;task["status"]="failed"
            if category=="source_read_failed" and _transient(exc):category="temporary_source"
            error=category
        else:
            task["status"]="done";error=None;done+=1
            progress["state_hash"]=_digest(state)
        task["attempts"]+=1
        progress["events"].append({"index":done-1 if error is None else done,"status":task["status"],
                                   "elapsed_ms":min(86400000,round((time.monotonic()-timer)*1000)),
                                   "error":error,"at":_stamp()})
        db.execute("UPDATE batch_queue SET progress=? WHERE id=1",(_json(progress),))
        return _status(plan,progress,state,done)


def run_queue(path,identity,reader,*,max_batches=1,retry_failed=False):
    if not _number(max_batches,1,31):raise ContractError("bounded batch count required")
    result=None
    for i in range(max_batches):
        result=run_next(path,identity,reader,retry_failed=retry_failed and i==0)
        if result["status"] in ("COMPLETE","BLOCKED"):break
    return result


def export_queue(path,identity):
    with _open(path) as db:
        plan,progress,state,done=_read_queue(db,identity)
        if done!=len(plan["batches"]):raise ContractError("complete queue required")
        return normalize_snapshot(state["catalog"],state["process"],state["utility"],_date(plan["start"]),_date(plan["end"]))



def handoff_queue(path,identity,destination):
    """Create a new v1 overlap cache from a complete queue, without source reread.
    The queue remains intact, its plan/checkpoint evidence is immutable.
    """
    if Path(destination).resolve()==Path(path).resolve():raise ContractError("independent overlap cache required")
    with _open(path) as source:
        plan,progress,state,done=_read_queue(source,identity)
        if done!=len(plan["batches"]):raise ContractError("complete queue required")
        # Recheck analytical validity before the existing cache receives the data.
        normalize_snapshot(state["catalog"],state["process"],state["utility"],_date(plan["start"]),_date(plan["end"]))
        payload=_json(state)
        with closing(_open_overlap(destination,new_only=True)) as dest:
            with dest:
                dest.execute("BEGIN IMMEDIATE")
                dest.execute("INSERT INTO snapshot_state VALUES(1,?,?)",(identity,payload))
                _overlap_attempt(dest,_stamp(),"completed",{"handoff_from_batch":True,"checkpoint":state["end"],
                      "retained_process_rows":len(state["process"]),"retained_utility_rows":len(state["utility"])})
        return {"scope":"synthetic-lab-batch-handoff","status":"PASS","production_ready":False,
                "checkpoint":state["end"],"process_rows":len(state["process"]),"utility_rows":len(state["utility"]),
                "source_reread":False,"source_completeness":"unverified"}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=("init","run","status","export","handoff"))
    p.add_argument("--profile",type=Path,required=True);p.add_argument("--queue",type=Path,required=True)
    p.add_argument("--backend",choices=("sqlite","postgresql"),default="sqlite")
    p.add_argument("--process-file",type=Path);p.add_argument("--utility-file",type=Path)
    p.add_argument("--process-database");p.add_argument("--utility-database");p.add_argument("--user");p.add_argument("--port",type=int,default=5432)
    p.add_argument("--start");p.add_argument("--end");p.add_argument("--scan-limit",type=int,default=100000)
    p.add_argument("--batch-cap",type=int,default=10000);p.add_argument("--retained-limit",type=int,default=100000)
    p.add_argument("--process-page-size",type=int,help="SQLite process keyset page size, default 2048; retained limits unchanged");p.add_argument("--max-batches",type=int,default=1);p.add_argument("--retry-failed",action="store_true")
    p.add_argument("--fixture-out",type=Path);p.add_argument("--summary-out",type=Path);p.add_argument("--overlap-cache",type=Path)
    p.add_argument("--approved-local-lab",action="store_true")
    a=p.parse_args()
    try:
        if not a.approved_local_lab or a.profile.stat().st_size>65536:raise ContractError("explicit local lab required")
        root=Path(__file__).resolve().parents[2];queue=_path(a.queue,root)
        profile=json.loads(a.profile.read_text(encoding="utf-8"),object_pairs_hook=_unique)
        protected=[queue,a.profile.resolve()]
        kwargs={}
        if a.backend=="sqlite":
            if any((a.process_database,a.utility_database,a.user)):raise ContractError("mixed backends")
            independent_files(a.process_file,a.utility_file)
            files=[a.process_file.resolve(),a.utility_file.resolve()]
            protected+=files
            if len(set(protected))!=4 or any(queue.exists() and f.exists() and queue.samefile(f) for f in protected[1:]):raise ContractError("queue must be separate")
            kwargs=dict(process_file=files[0],utility_file=files[1])
            identity=binding(profile,["sqlite",*map(str,files)])
            page_size=2048 if a.process_page_size is None else a.process_page_size
            if not _number(page_size,1,10000):raise ContractError("invalid process page size")
            reader=lambda lo,hi,cap:read_sqlite_rows(profile,*files,lo,hi,cap,process_page_size=page_size)
        else:
            if a.process_file or a.utility_file or a.process_page_size is not None:raise ContractError("mixed backends or SQLite-only process page size")
            from .lab_postgres import validate_target,read_postgres_rows
            for db in (a.process_database,a.utility_database):validate_target(db,a.user,a.port)
            if a.process_database==a.utility_database:raise ContractError("independent local sources")
            kwargs=dict(process_database=a.process_database,utility_database=a.utility_database,user=a.user,port=a.port)
            identity=binding(profile,["postgresql",a.process_database,a.utility_database,a.user,a.port])
            reader=lambda lo,hi,cap:read_postgres_rows(profile,a.process_database,a.utility_database,a.user,a.port,lo,hi,cap)
        if a.action=="init":
            if queue.exists() or not a.start or not a.end:raise ContractError("new queue and window required")
            q=quality_report(profile,_date(a.start),_date(a.end),a.backend,limit=a.scan_limit,batch_cap=a.batch_cap,**kwargs)
            result=create_queue(queue,identity,q,a.retained_limit)
        elif a.action=="run":result=run_queue(queue,identity,reader,max_batches=a.max_batches,retry_failed=a.retry_failed)
        elif a.action=="status":result=queue_status(queue,identity)
        elif a.action=="handoff":
            if not a.overlap_cache:raise ContractError("new overlap cache required")
            destination=_path(a.overlap_cache,root)
            if destination in protected or destination.exists():raise ContractError("independent new cache required")
            result=handoff_queue(queue,identity,destination)
        else:
            if not a.fixture_out or not a.summary_out:raise ContractError("new export paths required")
            outs=[_path(v,root) for v in (a.fixture_out,a.summary_out)]
            if len(set(protected+outs))!=len(protected)+2 or any(x.exists() for x in outs):raise ContractError("new independent exports required")
            fixture,summary=export_queue(queue,identity)
            for path,data in zip(outs,(fixture,summary)):
                with path.open("x",encoding="utf-8") as out:out.write(_json(data))
            result=queue_status(queue,identity)
        print(_json(result));return 2 if result["status"]=="BLOCKED" else 0
    except Exception:
        print('{"scope":"synthetic-lab-batch","status":"BLOCKED","production_ready":false}')
        return 2

if __name__=="__main__":raise SystemExit(main())
