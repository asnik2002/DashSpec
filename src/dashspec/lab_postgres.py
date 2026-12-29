"""Optional loopback-only PostgreSQL adapter for the synthetic DashSpec lab.

No production mode, no migrations, no writes, no automatic retries. Install
psycopg separately on the authorized lab host; SQL Server remains canonical.
"""
from __future__ import annotations
import argparse
from datetime import date
import json
import os
from pathlib import Path
import re

from .core import ContractError
from .lab_snapshot import _bounds, validate_mapping, select_plan, normalize_snapshot


def validate_target(database, user, port):
    if (not isinstance(database,str) or not re.fullmatch(r"dashspec_lab_[a-z0-9_]{1,49}",database)
        or not isinstance(user,str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}",user)
        or type(port) is not int or not 1<=port<=65535):
        raise ContractError("explicit local lab database, username and port required")


def open_lab(database, user, port):
    validate_target(database,user,port)
    # Disallow libpq implicit service/host/options configuration. Password
    # may be provided through the dedicated environment variable or approved passfile.
    if any(k.startswith("PG") for k in os.environ):
        raise ContractError("unset PG* environment overrides for this isolated lab")
    import psycopg
    from psycopg.rows import dict_row
    # Explicit loopback and hostaddr prevent DNS, service or remote host resolution.
    conn=psycopg.connect(host="127.0.0.1",hostaddr="127.0.0.1",port=port,
         dbname=database,user=user,password=os.environ.get("DASHSPEC_LAB_PG_PASSWORD"),
         connect_timeout=5,application_name="dashspec-synthetic-lab",
         options="-c statement_timeout=5000 -c lock_timeout=2000 -c default_transaction_read_only=on",
         row_factory=dict_row)
    try:
        conn.read_only=True
        conn.isolation_level=psycopg.IsolationLevel.REPEATABLE_READ
        return conn
    except Exception:
        conn.close()
        raise


def validate_table_mapping(conn,m,stable_key=None):
    """Validate exact local lab table/column metadata and optionally a primary key."""
    # Exact names are bound as values, not interpolated into metadata queries.
    obj=conn.execute(
        "SELECT table_type FROM information_schema.tables WHERE table_schema=%s AND table_name=%s",
        (m["schema"],m["table"])).fetchall()
    if obj!=[{"table_type":"BASE TABLE"}]:
        raise ContractError("mapped base table not found")
    info=conn.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_schema=%s AND table_name=%s",
        (m["schema"],m["table"])).fetchall()
    if not set(m["columns"].values()) <= {x["column_name"] for x in info}:
        raise ContractError("exact physical column missing")
    if stable_key is not None:
        keys=conn.execute(
            "SELECT a.attname AS column_name FROM pg_catalog.pg_index i "
            "JOIN pg_catalog.pg_class c ON c.oid=i.indrelid "
            "JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace "
            "JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum,ord) ON k.ord<=i.indnkeyatts "
            "JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum "
            "WHERE n.nspname=%s AND c.relname=%s AND i.indisprimary AND i.indisvalid "
            "ORDER BY k.ord",(m["schema"],m["table"])).fetchall()
        if keys!=[{"column_name":stable_key}]:
            raise ContractError("single stable key required in local lab")


def _read(conn, profile, kind, start, end, limit):
    m=profile[kind]
    validate_table_mapping(conn,m,m["columns"]["id"] if kind!="utility" else None)
    sql,params=select_plan(profile,kind,start,end,limit,"postgresql")
    rows=conn.execute(sql,params).fetchall()
    if len(rows)>limit:
        raise ContractError("row cap exceeded: narrow the date window")
    return rows


def _identity(conn, expected):
    identity=conn.execute("SELECT current_database() AS db, current_setting('transaction_read_only') AS ro, "
                          "current_setting('transaction_isolation') AS isolation").fetchone()
    if identity!={"db":expected,"ro":"on","isolation":"repeatable read"}:
        raise ContractError("lab database identity or transaction policy mismatch")


def read_postgres_rows(profile, process_database, utility_database, user, port, start, end, limit=100000,
                       connector=open_lab):
    validate_mapping(profile)
    _bounds(start,end,limit)
    for db in (process_database,utility_database): validate_target(db,user,port)
    if process_database==utility_database:
        raise ContractError("independent lab databases required")
    with connector(process_database,user,port) as conn:
        _identity(conn,process_database)
        catalog=_read(conn,profile,"catalog",start,end,limit)
        process=_read(conn,profile,"process",start,end,limit)
    with connector(utility_database,user,port) as conn:
        _identity(conn,utility_database)
        utility=_read(conn,profile,"utility",start,end,limit)
    return catalog,process,utility


def snapshot_postgres(profile, process_database, utility_database, user, port, start, end, limit=100000,
                      connector=open_lab):
    return normalize_snapshot(*read_postgres_rows(profile,process_database,utility_database,user,port,start,end,limit,connector),start,end)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ("profile","process-database","utility-database","user","start","end","fixture-out","summary-out"):
        p.add_argument("--"+arg,required=True)
    p.add_argument("--port",type=int,default=5432)
    p.add_argument("--limit",type=int,default=100000)
    p.add_argument("--approved-local-lab",action="store_true",help="Confirm both local databases contain synthetic data only")
    a=p.parse_args()
    try:
        if not a.approved_local_lab: raise ContractError("explicit lab approval required")
        profile_path=Path(a.profile).resolve()
        outputs=[Path(a.fixture_out).resolve(),Path(a.summary_out).resolve()]
        root=Path(__file__).resolve().parents[2]
        if len(set([profile_path,*outputs]))!=3 or any(q.exists() or root in q.parents for q in outputs):
            raise ContractError("new output files outside repository required")
        if profile_path.stat().st_size>65536: raise ContractError("profile too large")
        fixture,summary=snapshot_postgres(json.loads(profile_path.read_text(encoding="utf-8")),
            a.process_database,a.utility_database,a.user,a.port,date.fromisoformat(a.start),date.fromisoformat(a.end),a.limit)
        for q,v in zip(outputs,(fixture,summary)):
            with q.open("x",encoding="utf-8") as f:json.dump(v,f,ensure_ascii=False,allow_nan=False,separators=(",",":"))
        print("PASS: synthetic PostgreSQL snapshot; production NOT RUN")
    except Exception:
        p.exit(2,"BLOCKED: local lab configuration, driver, metadata or snapshot failed; inspect locally.\n")

if __name__=="__main__":
    main()
