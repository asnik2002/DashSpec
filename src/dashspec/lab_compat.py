"""Conservative SQL Server/private metadata vs local synthetic SQLite/PostgreSQL.

No corporate connection, no row reads, no DDL, no inferred physical names.
The public report contains only logical field names and categorical results.
"""
from contextlib import closing
import argparse
import json
from pathlib import Path

from .agent_read import ident
from .core import ContractError
from .lab_snapshot import _connect
from .lab_postgres import open_lab,validate_target,_identity
from .pilot_metadata import read_review,_review,_structure
from .pilot_preflight import DOMAINS
from .pilot_profile import _unique

MAX_COLUMNS=256
INTEGER_BITS={"tinyint":8,"smallint":16,"int":32,"bigint":64}
PG_INTEGER_BITS={"smallint":16,"integer":32,"bigint":64}
TEXT={"char","nchar","varchar","nvarchar"}
PG_TEXT={"character","character varying","text"}


def _sqlite_affinity(declaration):
    t=declaration.upper()
    if "INT" in t:return "integer"
    if any(x in t for x in ("CHAR","CLOB","TEXT")):return "text"
    if not t or "BLOB" in t:return "blob"
    if any(x in t for x in ("REAL","FLOA","DOUB")):return "real"
    return "numeric"


def sqlite_metadata(db,table):
    ident(table)
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? COLLATE BINARY",(table,)).fetchone():
        raise ContractError("exact local table missing")
    rows=db.execute("PRAGMA table_info("+ident(table)+")").fetchall()
    if not 1<=len(rows)<=MAX_COLUMNS:raise ContractError("metadata cap")
    # SQLite PK does not implicitly mean NOT NULL, except a true rowid alias.
    pk=tuple(r["name"] for r in sorted((r for r in rows if r["pk"]),key=lambda r:r["pk"]))
    indexes=db.execute("PRAGMA index_list("+ident(table)+")").fetchall()
    if len(indexes)>MAX_COLUMNS:raise ContractError("metadata cap")
    has_pk_index=any(r["origin"]=="pk" for r in indexes)
    rowid_pk=len(pk)==1 and not has_pk_index and any(r["name"]==pk[0] and r["type"].upper()=="INTEGER" for r in rows)
    keys=set()
    if pk:keys.add(pk)
    for r in indexes:
        if r["unique"] and not r["partial"]:
            # Bind index names; only named column keys, not expression indexes.
            ix=db.execute("SELECT name FROM pragma_index_info(?) ORDER BY seqno",(r["name"],)).fetchall()
            if ix and len(ix)<=MAX_COLUMNS and all(x["name"] is not None for x in ix):
                keys.add(tuple(x["name"] for x in ix))
    fks=db.execute("PRAGMA foreign_key_list("+ident(table)+")").fetchall()
    if len(fks)>MAX_COLUMNS:raise ContractError("metadata cap")
    return {"columns":{r["name"]:{"type":_sqlite_affinity(r["type"]),
              "nullable":not bool(r["notnull"] or rowid_pk and r["name"]==pk[0]),
              "length":None,"precision":None,"scale":None,"time_precision":None} for r in rows},
            "keys":keys,"primary":pk,"foreign_keys":len({r["id"] for r in fks}),
            "foreign_key_columns":{r["from"] for r in fks}}


def postgres_metadata(conn,schema,table):
    ident(schema);ident(table)
    if conn.execute("SELECT table_type FROM information_schema.tables WHERE table_schema=%s AND table_name=%s",(schema,table)).fetchall()!=[{"table_type":"BASE TABLE"}]:
        raise ContractError("exact local table missing")
    rows=conn.execute("SELECT column_name,data_type,is_nullable,character_maximum_length,"
       "numeric_precision,numeric_scale,datetime_precision FROM information_schema.columns "
       "WHERE table_schema=%s AND table_name=%s ORDER BY ordinal_position LIMIT 257",(schema,table)).fetchall()
    if not 1<=len(rows)<=MAX_COLUMNS or len({r["column_name"] for r in rows})!=len(rows):raise ContractError("metadata cap or duplicate")
    columns={}
    for r in rows:
        if r["is_nullable"] not in ("YES","NO"):raise ContractError("nullable metadata")
        columns[r["column_name"]]={"type":r["data_type"],"nullable":r["is_nullable"]=="YES","length":r["character_maximum_length"],
           "precision":r["numeric_precision"],"scale":r["numeric_scale"],"time_precision":r["datetime_precision"]}
    rows=conn.execute("SELECT i.indexrelid AS key_id,i.indisprimary AS is_primary,k.ord,a.attname AS name "
       "FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indrelid "
       "JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace "
       "JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum,ord) ON k.ord<=i.indnkeyatts "
       "JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum "
       "WHERE n.nspname=%s AND c.relname=%s AND i.indisunique AND i.indisvalid AND i.indisready "
       "AND i.indpred IS NULL AND i.indexprs IS NULL ORDER BY i.indexrelid,k.ord LIMIT 257",(schema,table)).fetchall()
    if len(rows)>MAX_COLUMNS:raise ContractError("metadata cap")
    groups={};primary=()
    for r in rows:
        key,flag=groups.setdefault(r["key_id"],([],r["is_primary"]))
        if type(r["is_primary"]) is not bool or flag!=r["is_primary"] or r["ord"]!=len(key)+1 or r["name"] not in columns:raise ContractError("key metadata")
        key.append(r["name"])
    for key,flag in groups.values():
        if flag:
            if primary:raise ContractError("ambiguous primary key")
            primary=tuple(key)
    rows=conn.execute("SELECT x.oid AS fk_id,a.attname AS name FROM pg_catalog.pg_constraint x "
       "JOIN pg_catalog.pg_class c ON c.oid=x.conrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace "
       "JOIN LATERAL unnest(x.conkey) AS k(attnum) ON true JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum "
       "WHERE n.nspname=%s AND c.relname=%s AND x.contype='f' ORDER BY x.oid LIMIT 257",(schema,table)).fetchall()
    if len(rows)>MAX_COLUMNS or any(r["name"] not in columns for r in rows):raise ContractError("foreign key metadata cap")
    return {"columns":columns,"keys":{tuple(k) for k,_ in groups.values()},"primary":primary,
            "foreign_keys":len({r["fk_id"] for r in rows}),"foreign_key_columns":{r["name"] for r in rows}}


def type_review(source,local,backend):
    """Return categorical type compatibility; never certify cross-engine semantics."""
    s,t=source["sql_type"].casefold(),local["type"]
    if source["nullable"]!=local["nullable"]:return "BLOCKED","nullability_mismatch"
    if backend=="sqlite":
        expected=("integer" if s in INTEGER_BITS or s=="bit" else "text" if s in TEXT|{"date","datetime","datetime2","datetimeoffset","smalldatetime","time","uniqueidentifier"} else
                  "numeric" if s in {"decimal","numeric","money","smallmoney"} else "real" if s in {"real","float"} else "blob" if s in {"binary","varbinary"} else None)
        return "REVIEW","sqlite_dynamic_affinity" if expected==t else "sqlite_affinity_or_encoding_review"
    if s in INTEGER_BITS:
        if t not in PG_INTEGER_BITS or PG_INTEGER_BITS[t] < (16 if s=="tinyint" else INTEGER_BITS[s]):return "BLOCKED","integer_range_or_type"
        return "REVIEW","integer_range_review" # SQL Server tinyint unsigned; PG signed range differs
    if s in TEXT:
        if t not in PG_TEXT:return "BLOCKED","text_type"
        n=source["max_length_bytes"];bound=None if n==-1 else n//2 if s in {"nchar","nvarchar"} else n
        length=local["length"]
        if length is not None and (bound is None or length<bound):return "BLOCKED","text_capacity"
        return "REVIEW","text_encoding_collation_review"
    if s in {"decimal","numeric"}:
        if t!="numeric":return "BLOCKED","decimal_type"
        p,q=local["precision"],local["scale"]
        if p is not None and (q is None or q<source["scale"] or p-q<source["precision"]-source["scale"]):
            return "BLOCKED","decimal_capacity"
        return "REVIEW","decimal_rounding_review"
    if s in {"datetime","datetime2","smalldatetime","datetimeoffset"}:
        expected="timestamp with time zone" if s=="datetimeoffset" else "timestamp without time zone"
        if t!=expected:return "BLOCKED","timestamp_timezone_type"
        if s in {"datetime2","datetimeoffset"} and (local["time_precision"] is None or local["time_precision"]<source["scale"]):
            return "BLOCKED","timestamp_precision"
        return "REVIEW","timestamp_semantics_review"
    if s in {"date","bit","uniqueidentifier","binary","varbinary"}:
        expected={"date":"date","bit":"boolean","uniqueidentifier":"uuid","binary":"bytea","varbinary":"bytea"}[s]
        return ("REVIEW","value_domain_review") if t==expected else ("BLOCKED","type_family")
    return "REVIEW","unsupported_type_semantics"


def compare_source(item,local,backend,domain):
    source=_structure(item,domain)
    if source is None:return {"status":"NOT RUN","reason":"source_metadata_missing"}
    columns={c["name"]:c for c in item["columns"]}; fields={}
    for logical,physical in sorted(item["target"]["columns"].items()):
        if physical not in columns or physical not in local["columns"]:
            status,reason="BLOCKED","exact_column_missing"
        else:status,reason=type_review(columns[physical],local["columns"][physical],backend)
        fields[logical]={"status":status,"reason":reason}
    key=item["target"]["columns"].get("record_id")
    stable_key=bool(key and (key,) in local["keys"] and key in local["columns"] and not local["columns"][key]["nullable"])
    blocked=not source[2] or not stable_key or any(x["status"]=="BLOCKED" for x in fields.values())
    return {"status":"BLOCKED" if blocked else "REVIEW","fields":fields,"local_stable_key_declared":stable_key,
            "source_mapping_complete":source[2],"local_declared_foreign_keys":local["foreign_keys"],
            "local_mapped_fk_columns":len(set(item["target"]["columns"].values())&local["foreign_key_columns"]),
            "source_foreign_keys":"NOT RUN","data_compatibility":"NOT RUN"}


def validate_local_profile(profile):
    if not isinstance(profile,dict) or set(profile)!={"scope",*DOMAINS} or profile["scope"]!="synthetic-lab-compat":
        raise ContractError("explicit synthetic compatibility scope required")
    for d in DOMAINS:
        m=profile[d]
        if not isinstance(m,dict) or set(m)!={"schema","table"}:raise ContractError("explicit local table mapping required")
        ident(m["schema"]);ident(m["table"])



def independent_files(first,second):
    if not first or not second:raise ContractError("two local source paths required")
    a,b=Path(first),Path(second)
    if a.resolve()==b.resolve() or (a.exists() and b.exists() and a.samefile(b)):
        raise ContractError("independent local sources required")

def compare_local(review,profile,backend,*,process_file=None,utility_file=None,process_database=None,utility_database=None,user=None,port=5432,connector=open_lab):
    sources=_review(review);validate_local_profile(profile)
    if backend=="sqlite":
        independent_files(process_file,utility_file)
        files=dict(zip(DOMAINS,(process_file,utility_file)))
    elif backend=="postgresql":
        for db in (process_database,utility_database):validate_target(db,user,port)
        if process_database==utility_database:raise ContractError("independent local sources required")
        databases=dict(zip(DOMAINS,(process_database,utility_database)))
    else:raise ContractError("unsupported backend")
    result={"scope":"synthetic-lab-compatibility","backend":backend,"production_ready":False,"sources":{}}
    for d in DOMAINS:
        m=profile[d]
        try:
            if backend=="sqlite":
                with closing(_connect(files[d])) as db: local=sqlite_metadata(db,m["table"])
            else:
                with connector(databases[d],user,port) as db:
                    _identity(db,databases[d]);local=postgres_metadata(db,m["schema"],m["table"])
            result["sources"][d]=compare_source(sources[d],local,backend,d)
        except Exception:
            result["sources"][d]={"status":"BLOCKED","reason":"local_metadata_unavailable"}
    states={x["status"] for x in result["sources"].values()}
    result["status"]="BLOCKED" if "BLOCKED" in states else "NOT RUN" if "NOT RUN" in states else "REVIEW"
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sql-review",type=Path,required=True);p.add_argument("--local-profile",type=Path,required=True)
    p.add_argument("--backend",choices=("sqlite","postgresql"),required=True)
    p.add_argument("--process-file",type=Path);p.add_argument("--utility-file",type=Path)
    p.add_argument("--process-database");p.add_argument("--utility-database");p.add_argument("--user");p.add_argument("--port",type=int,default=5432)
    p.add_argument("--approved-local-lab",action="store_true")
    a=p.parse_args()
    try:
        if not a.approved_local_lab:raise ContractError("explicit local lab required")
        if (a.backend=="sqlite" and any((a.process_database,a.utility_database,a.user))
            or a.backend=="postgresql" and any((a.process_file,a.utility_file))):raise ContractError("mixed backends")
        if a.local_profile.stat().st_size>65536:raise ContractError("profile cap")
        root=Path(__file__).resolve().parents[2]
        report=compare_local(read_review(a.sql_review,root),json.loads(a.local_profile.read_text(encoding="utf-8"),object_pairs_hook=_unique),a.backend,
                             process_file=a.process_file,utility_file=a.utility_file,process_database=a.process_database,
                             utility_database=a.utility_database,user=a.user,port=a.port)
        print(json.dumps(report,ensure_ascii=True,sort_keys=True))
        return 0 if report["status"]=="REVIEW" else 2
    except Exception:
        print('{"status":"BLOCKED","scope":"synthetic-lab-compatibility","production_ready":false}')
        return 2

if __name__=="__main__":raise SystemExit(main())
