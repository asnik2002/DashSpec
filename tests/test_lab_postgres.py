from datetime import date, datetime
import unittest
from dashspec.core import ContractError
from dashspec.lab_snapshot import FIELDS,select_plan,normalize_snapshot
from dashspec.lab_postgres import snapshot_postgres,validate_target

P="dashspec_lab_programs";U="dashspec_lab_utilities"
START=date(2026,11,1);END=date(2026,11,2)
PROFILE={"scope":"synthetic-lab",**{k:{"table":k,"schema":"demo","columns":{v:v for v in fields}} for k,fields in FIELDS.items()}}
CAT=[{"id":1,"name":"DEMO CAD","group":"CAD","purchased":None}]
PROC=[{"id":i,"time":datetime(2026,11,1,8,0,i),"product":1,"user":"demo_user","device":"DEMO-PC","source":"DEMO","event":"ProcessSeen","version":"1"} for i in (1,2)]
UTIL=[dict(time=datetime(2026,11,1,8),product="DEMO CAD",user="demo_user",device="DEMO-PC",form="demo",function="demo",project="demo",role="demo",location="demo",version="1",delta=None)]

class Fake:
    def __init__(self,db,*,wrong=False,oversize=False,missing=False):self.db=db;self.wrong=wrong;self.oversize=oversize;self.missing=missing;self.calls=[];self.closed=False
    def __enter__(self):return self
    def __exit__(self,*a):self.closed=True
    def execute(self,sql,params=()):
        self.calls.append((sql,params))
        if "current_database()" in sql:self.rows=[{"db":self.db,"ro":"off" if self.wrong else "on","isolation":"repeatable read"}]
        elif "information_schema.tables" in sql:self.rows=[{"table_type":"BASE TABLE"}]
        elif "information_schema.columns" in sql:
            self.rows=[{"column_name":n} for n in FIELDS[params[1]] if not(self.missing and n=="id")]
        elif "pg_catalog.pg_index" in sql:self.rows=[{"column_name":"id"}]
        elif '"demo"."catalog"' in sql:self.rows=CAT
        elif '"demo"."process"' in sql:self.rows=PROC*100 if self.oversize else PROC
        elif '"demo"."utility"' in sql:self.rows=UTIL
        else:raise AssertionError(sql)
        return self
    def fetchall(self):return self.rows
    def fetchone(self):return self.rows[0]

class PostgresLabTests(unittest.TestCase):
    def test_parameterized_sql_dialect(self):
        pg,pp=select_plan(PROFILE,"process",START,END,5,"postgresql")
        ms,mp=select_plan(PROFILE,"process",START,END,5,"sqlserver")
        self.assertIn('FROM "demo"."process"',pg)
        self.assertIn('WHERE "time" >= %s AND "time" < %s',pg)
        self.assertTrue(pg.endswith('ORDER BY "time", "id" LIMIT %s'))
        self.assertEqual(pp,(datetime(2026,11,1),datetime(2026,11,2),6))
        self.assertEqual(mp,(6,"2026-11-01","2026-11-02"))
        self.assertIn("TOP (?)",ms)
    def test_semantic_equivalence_of_driver_values(self):
        f,g=Fake(P),Fake(U)
        result=snapshot_postgres(PROFILE,P,U,"lab_user",5432,START,END,100,lambda db,*_:f if db==P else g)
        strings=lambda rows:[dict(x,time=x["time"].isoformat(" ")) for x in rows]
        self.assertEqual(result,normalize_snapshot(CAT,strings(PROC),strings(UTIL),START,END))
        self.assertEqual(result[1]["deduplicated_observations"],1)
        self.assertTrue(f.closed and g.closed)
        self.assertTrue(all(s.startswith("SELECT ") for s,_ in f.calls+g.calls))
    def test_targets_reject_production_and_invalid_port(self):
        for db,user,port in [("production","lab_user",5432),(P,"bad user",5432),(P,"lab_user",0),(P,"lab_user",True)]:
            with self.assertRaises(ContractError):validate_target(db,user,port)
        with self.assertRaises(ContractError):snapshot_postgres(PROFILE,P,P,"lab_user",5432,START,END)
    def test_policy_cap_metadata_fail_closed(self):
        for opt,reason in [({"wrong":True},"policy"),({"oversize":True},"cap"),({"missing":True},"column")]:
            f=Fake(P,**opt)
            with self.assertRaisesRegex(ContractError,reason):
                snapshot_postgres(PROFILE,P,U,"lab_user",5432,START,END,10,lambda *_:f)
            self.assertTrue(f.closed)
    def test_utility_identity_not_invented(self):
        f,g=Fake(P),Fake(U)
        _,s=snapshot_postgres(PROFILE,P,U,"lab_user",5432,START,END,10,lambda db,*_:f if db==P else g)
        self.assertFalse(any("pg_index" in sql for sql,_ in g.calls))
        self.assertIsNone(s["utility_duration"]);self.assertEqual(s["utility_identity"],"unconfirmed")

if __name__=="__main__":unittest.main()
