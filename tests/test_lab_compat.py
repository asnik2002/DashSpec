import copy
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest

from dashspec.lab_compat import compare_local,postgres_metadata,sqlite_metadata,type_review
from dashspec.lab_snapshot import _connect
from dashspec.core import ContractError
from test_pilot_metadata import snapshot

LOCAL={"scope":"synthetic-lab-compat","programs":{"schema":"demo","table":"programs"},"utilities":{"schema":"demo","table":"utilities"}}
P="dashspec_lab_programs";U="dashspec_lab_utilities"

class FakePG:
    def __init__(self,db,domain):
        self.db=db;self.domain=domain;self.calls=[];self.closed=False
    def __enter__(self):return self
    def __exit__(self,*_):self.closed=True
    def execute(self,sql,params=()):
        self.calls.append((sql,params))
        item=snapshot()["sources"][self.domain]
        if "current_database()" in sql:self.rows=[{"db":self.db,"ro":"on","isolation":"repeatable read"}]
        elif "information_schema.tables" in sql:self.rows=[{"table_type":"BASE TABLE"}]
        elif "information_schema.columns" in sql:
            self.rows=[{"column_name":c["name"],"data_type":{"bigint":"bigint","datetime2":"timestamp without time zone","nvarchar":"character varying"}[c["sql_type"]],
                        "is_nullable":"NO","character_maximum_length":128 if c["sql_type"]=="nvarchar" else None,
                        "numeric_precision":64 if c["sql_type"]=="bigint" else None,"numeric_scale":0 if c["sql_type"]=="bigint" else None,
                        "datetime_precision":6 if c["sql_type"]=="datetime2" else None} for c in item["columns"]]
        elif "pg_catalog.pg_index" in sql:self.rows=[{"key_id":1,"is_primary":True,"ord":1,"name":item["target"]["columns"]["record_id"]}]
        elif "pg_catalog.pg_constraint" in sql:self.rows=[{"fk_id":1,"name":item["target"]["columns"]["user"]}]
        else:raise AssertionError(sql)
        return self
    def fetchall(self):return self.rows
    def fetchone(self):return self.rows[0]

class CompatTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.p,self.u=(Path(self.temp.name)/n for n in ("p.sqlite","u.sqlite"))
        for path,domain in [(self.p,"programs"),(self.u,"utilities")]:
            item=snapshot()["sources"][domain]
            cols=[]
            for c in item["columns"]:
                decl="INTEGER PRIMARY KEY" if c["sql_type"]=="bigint" else "TEXT NOT NULL"
                cols.append('"'+c["name"]+'" '+decl)
            with sqlite3.connect(path) as db:
                db.execute("CREATE TABLE other(id INTEGER PRIMARY KEY)")
                user=item["target"]["columns"]["user"]
                db.execute("CREATE TABLE "+domain+"("+",".join(cols)+', FOREIGN KEY("'+user+'") REFERENCES other(id))')
    def test_sqlite_exact_names_keys_and_fk_redacted(self):
        import hashlib,json
        before=[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)]
        r=compare_local(snapshot(),LOCAL,"sqlite",process_file=self.p,utility_file=self.u)
        self.assertEqual(r["status"],"REVIEW")
        self.assertEqual(r["sources"]["programs"]["local_declared_foreign_keys"],1)
        self.assertEqual(r["sources"]["programs"]["local_mapped_fk_columns"],1)
        self.assertTrue(r["sources"]["programs"]["local_stable_key_declared"])
        self.assertFalse(r["production_ready"])
        self.assertNotIn("EventId",json.dumps(r));self.assertNotIn("other",json.dumps(r))
        self.assertEqual(before,[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)])
    def test_case_and_missing_object_independent(self):
        a=snapshot();a["sources"]["programs"]["target"]["columns"]["record_id"]="eventid"
        r=compare_local(a,LOCAL,"sqlite",process_file=self.p,utility_file=self.u)
        self.assertEqual(r["sources"]["programs"]["fields"]["record_id"]["reason"],"exact_column_missing")
        self.assertEqual(r["sources"]["utilities"]["status"],"REVIEW")
        m=copy.deepcopy(LOCAL);m["programs"]["table"]="Programs"
        r=compare_local(snapshot(),m,"sqlite",process_file=self.p,utility_file=self.u)
        self.assertEqual(r["sources"]["programs"]["reason"],"local_metadata_unavailable")
    def test_partial_unique_and_nullable_sqlite_key_not_admitted(self):
        with sqlite3.connect(self.p) as db:
            db.execute("CREATE TABLE nullable(id TEXT PRIMARY KEY,x TEXT)")
            db.execute("CREATE UNIQUE INDEX partial ON nullable(x) WHERE x IS NOT NULL")
        with closing(_connect(self.p)) as db:
            m=sqlite_metadata(db,"nullable")
        self.assertTrue(m["columns"]["id"]["nullable"])
        self.assertNotIn(("x",),m["keys"])
    def test_pg_types_key_fk_and_readonly(self):
        f,g=FakePG(P,"programs"),FakePG(U,"utilities")
        r=compare_local(snapshot(),LOCAL,"postgresql",process_database=P,utility_database=U,user="lab_user",connector=lambda db,*_:f if db==P else g)
        self.assertEqual(r["status"],"REVIEW")
        self.assertEqual(r["sources"]["programs"]["local_declared_foreign_keys"],1)
        self.assertTrue(f.closed and g.closed)
        self.assertTrue(all(sql.startswith("SELECT ") for obj in (f,g) for sql,_ in obj.calls))
        self.assertEqual(f.calls[-1][1],("demo","programs"))
    def test_range_timezone_precision_and_nullability(self):
        a={"sql_type":"bigint","nullable":False,"max_length_bytes":8,"precision":19,"scale":0}
        b={"type":"integer","nullable":False,"length":None,"precision":32,"scale":0,"time_precision":None}
        self.assertEqual(type_review(a,b,"postgresql"),("BLOCKED","integer_range_or_type"))
        a.update(sql_type="datetime2",scale=7);b.update(type="timestamp without time zone",time_precision=6)
        self.assertEqual(type_review(a,b,"postgresql"),("BLOCKED","timestamp_precision"))
        a.update(sql_type="datetimeoffset",scale=6)
        self.assertEqual(type_review(a,b,"postgresql"),("BLOCKED","timestamp_timezone_type"))
        a.update(sql_type="nvarchar",max_length_bytes=100);b.update(type="character varying",length=49)
        self.assertEqual(type_review(a,b,"postgresql"),("BLOCKED","text_capacity"))
        b.update(length=50,nullable=True)
        self.assertEqual(type_review(a,b,"postgresql"),("BLOCKED","nullability_mismatch"))
    def test_decimal_capacity_and_unknown(self):
        a={"sql_type":"decimal","nullable":False,"max_length_bytes":9,"precision":12,"scale":3}
        b={"type":"numeric","nullable":False,"length":None,"precision":12,"scale":4,"time_precision":None}
        self.assertEqual(type_review(a,b,"postgresql"),("BLOCKED","decimal_capacity"))
        b.update(precision=13);self.assertEqual(type_review(a,b,"postgresql")[0],"REVIEW")
        a.update(sql_type="custom");self.assertEqual(type_review(a,b,"postgresql")[0],"REVIEW")
    def test_production_and_mixed_source_rejected(self):
        with self.assertRaises(ContractError):compare_local(snapshot(),LOCAL,"sqlite",process_file=self.p,utility_file=self.p)
        with self.assertRaises(ContractError):compare_local(snapshot(),LOCAL,"postgresql",process_database="production",utility_database=U,user="lab_user")

    def test_missing_file_does_not_block_other_source(self):
        self.p.unlink()
        r=compare_local(snapshot(),LOCAL,"sqlite",process_file=self.p,utility_file=self.u)
        self.assertEqual(r["sources"]["programs"]["status"],"BLOCKED")
        self.assertEqual(r["sources"]["utilities"]["status"],"REVIEW")
