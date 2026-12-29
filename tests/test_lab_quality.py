import hashlib
import sqlite3
from datetime import date
import unittest

from dashspec.lab_quality import quality_report
import test_lab_snapshot

class QualityTests(unittest.TestCase):
    def setUp(self):
        # Reuse the lab fixture constructor without inheriting its test cases.
        obj=test_lab_snapshot.LabSnapshotTests()
        obj.setUp();self.addCleanup(obj.doCleanups)
        self.p,self.u,self.profile=obj.p,obj.u,obj.profile
        self.start,self.end=date(2026,11,1),date(2026,11,3)
    def run_quality(self,limit=100):
        return quality_report(self.profile,self.start,self.end,"sqlite",process_file=self.p,utility_file=self.u,limit=limit)
    def test_full_scan_readonly_and_no_faked_coverage(self):
        before=[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)]
        r=self.run_quality()
        self.assertEqual(r["status"],"REVIEW")
        p,u=r["sources"]["process"],r["sources"]["utility"]
        self.assertEqual(p["checks"]["repeated_presence_bucket"],1)
        self.assertEqual(p["rows"],3);self.assertEqual(p["window_rows"],3)
        self.assertEqual(u["days_without_observations"],1)
        self.assertIsNone(u["coverage"]);self.assertIsNone(u["duration"])
        self.assertEqual(before,[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)])
    def test_invalid_timestamp_outside_predicate_orphan_and_bad_markers(self):
        with sqlite3.connect(self.p) as db:
            db.execute("UPDATE process SET time=NULL WHERE id=1")
            db.execute("UPDATE process SET time='invalid',product=99 WHERE id=2")
            db.execute("UPDATE process SET time='2026-11-02T00:00:00+03:00',user='private-user' WHERE id=3")
        r=self.run_quality();p=r["sources"]["process"]
        self.assertEqual(r["status"],"BLOCKED")
        self.assertEqual(p["checks"]["invalid_timestamp"],2);self.assertEqual(p["checks"]["offset_timestamp"],1)
        self.assertEqual(p["checks"]["orphan_product"],1);self.assertEqual(p["checks"]["invalid_markers"],1)
        self.assertEqual(r["sources"]["utility"]["status"],"REVIEW")
        import json
        self.assertNotIn("private-user",json.dumps(r))
    def test_utility_equal_rows_are_not_deduplicated(self):
        with sqlite3.connect(self.u) as db:db.execute("INSERT INTO utility SELECT * FROM utility")
        u=self.run_quality()["sources"]["utility"]
        self.assertEqual(u["rows"],2);self.assertEqual(u["checks"]["identical_utility_occurrences"],1)
        self.assertFalse(u["exact_repeat_is_duplicate"]);self.assertIsNone(u["stable_identity_declared"])
    def test_cap_and_partial_source_independent(self):
        r=self.run_quality(1)
        self.assertEqual(r["sources"]["process"]["reason"],"row_cap_exceeded")
        self.assertIsNone(r["sources"]["process"]["rows"])
        self.assertEqual(r["sources"]["utility"]["rows"],1)
    def test_duplicate_unconstrained_id_detected(self):
        with sqlite3.connect(self.p) as db:
            db.executescript("ALTER TABLE process RENAME TO old; CREATE TABLE process AS SELECT * FROM old; INSERT INTO process SELECT * FROM old WHERE id=1")
        p=self.run_quality()["sources"]["process"]
        self.assertEqual(p["status"],"BLOCKED");self.assertFalse(p["stable_identity_declared"]);self.assertEqual(p["checks"]["duplicate_id"],1)
    def test_catalog_invalid_does_not_claim_checked_reference(self):
        with sqlite3.connect(self.p) as db:db.execute("UPDATE catalog SET purchased=-1")
        r=self.run_quality()
        self.assertIsNone(r["sources"]["process"]["checks"]["orphan_product"])
        self.assertEqual(r["sources"]["process"]["catalog_reference_check"],"NOT RUN")
        self.assertEqual(r["sources"]["utility"]["catalog_name_match"],"NOT RUN")

    def test_postgres_quality_reads_all_rows_under_readonly_mock(self):
        from test_lab_postgres import PROFILE,P,U,CAT,PROC,UTIL
        from dashspec.lab_snapshot import FIELDS
        class Fake:
            def __init__(self,db):self.db=db;self.calls=[];self.closed=False
            def __enter__(self):return self
            def __exit__(self,*_):self.closed=True
            def execute(self,sql,params=()):
                self.calls.append((sql,params))
                if "current_database()" in sql:self.rows=[{"db":self.db,"ro":"on","isolation":"repeatable read"}]
                elif "information_schema.tables" in sql:self.rows=[{"table_type":"BASE TABLE"}]
                elif "information_schema.columns" in sql:
                    self.rows=[{"column_name":k,"data_type":"text","is_nullable":"NO","character_maximum_length":None,
                                "numeric_precision":None,"numeric_scale":None,"datetime_precision":None} for k in FIELDS[params[1]]]
                elif "pg_catalog.pg_index" in sql:self.rows=[] if params[1]=="utility" else [{"key_id":1,"is_primary":True,"ord":1,"name":"id"}]
                elif "pg_catalog.pg_constraint" in sql:self.rows=[]
                elif 'FROM "demo"."catalog"' in sql:self.rows=CAT
                elif 'FROM "demo"."process"' in sql:self.rows=PROC
                elif 'FROM "demo"."utility"' in sql:self.rows=UTIL
                else:raise AssertionError(sql)
                return self
            def fetchall(self):return self.rows
            def fetchone(self):return self.rows[0]
        f,g=Fake(P),Fake(U)
        r=quality_report(PROFILE,self.start,self.end,"postgresql",process_database=P,utility_database=U,user="lab_user",connector=lambda db,*_:f if db==P else g)
        self.assertEqual(r["status"],"REVIEW")
        self.assertEqual(r["sources"]["process"]["rows"],2)
        self.assertTrue(f.closed and g.closed)
        self.assertTrue(all(sql.startswith("SELECT ") for obj in (f,g) for sql,_ in obj.calls))
        self.assertTrue(any(sql.endswith("LIMIT %s") and "WHERE" not in sql for sql,_ in f.calls))

    def test_batch_plan_contiguous_and_oversized_day_blocked(self):
        from dashspec.lab_quality import plan_batches
        r=self.run_quality()
        b=plan_batches(r,2)
        self.assertEqual(b["status"],"REVIEW")
        self.assertEqual(b["batches"],[
            {"start":"2026-11-01","end_exclusive":"2026-11-02","process_rows":2,"utility_rows":1},
            {"start":"2026-11-02","end_exclusive":"2026-11-03","process_rows":1,"utility_rows":0}])
        b=plan_batches(r,1)
        self.assertEqual(b["status"],"BLOCKED")
        self.assertEqual(b["oversized_days"],["2026-11-01"]);self.assertEqual(b["batches"],[])
        self.assertEqual(plan_batches(self.run_quality(1),2)["status"],"NOT RUN")

    def test_missing_file_preserves_other_scan(self):
        self.p.unlink()
        r=self.run_quality()
        self.assertEqual(r["sources"]["process"]["reason"],"source_unavailable")
        self.assertEqual(r["sources"]["utility"]["status"],"REVIEW")
        self.assertEqual(r["batch_plan"]["status"],"NOT RUN")
