import hashlib
import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path

from dashspec.core import ContractError
from dashspec.lab_snapshot import FIELDS, snapshot, select_plan


class LabSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.p, self.u = (Path(self.tmp.name)/n for n in ("p.sqlite","u.sqlite"))
        self.profile = {"scope":"synthetic-lab", **{
            k:{"table":k,"schema":"fixture","columns":{f:f for f in fields}}
            for k, fields in FIELDS.items()}}
        with sqlite3.connect(self.p) as db:
            db.executescript("""
            CREATE TABLE catalog(id INTEGER PRIMARY KEY,name TEXT,[group] TEXT,purchased INTEGER);
            INSERT INTO catalog VALUES(1,'DEMO A','g',NULL);
            CREATE TABLE process(id INTEGER PRIMARY KEY,time TEXT,product INTEGER,user TEXT,device TEXT,
                                 source TEXT,event TEXT,version TEXT);
            INSERT INTO process VALUES
              (1,'2026-11-01 08:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','1'),
              (2,'2026-11-01 08:00:01',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','1'),
              (3,'2026-11-02 00:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','2');
            """)
        with sqlite3.connect(self.u) as db:
            db.executescript("""
            CREATE TABLE utility(time TEXT,product TEXT,user TEXT,device TEXT,form TEXT,function TEXT,
              project TEXT,role TEXT,location TEXT,version TEXT,delta INTEGER);
            INSERT INTO utility VALUES('2026-11-01 10:00:00','DEMO A','demo_u','DEMO-PC',
               'f','fn','project','role','location','1',NULL);
            """)
        self.start, self.end = date(2026,11,1), date(2026,11,2)

    def run_snapshot(self, limit=100):
        return snapshot(self.profile,self.p,self.u,self.start,self.end,limit)

    def test_dedup_bounded_and_read_only(self):
        before = [hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)]
        fixture, summary = self.run_snapshot()
        self.assertEqual(len(fixture["metrics"]),1)
        self.assertEqual(fixture["metrics"][0]["source"]["source_record_refs"],["fixture-lab-1","fixture-lab-2"])
        self.assertEqual(summary["source_rows"],{"process":2,"utility":1,"catalog":1})
        self.assertEqual(summary["deduplicated_observations"],1)
        self.assertIsNone(summary["license_usage"])
        self.assertIsNone(summary["utility_duration"])
        self.assertIsNone(summary["catalog_purchased"][0]["purchased"])
        self.assertEqual(summary["utility_counts"]["project"],{"project":1})
        self.assertEqual(before,[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)])

    def test_cap_is_not_silent(self):
        with self.assertRaisesRegex(ContractError,"row cap"):
            self.run_snapshot(1)

    def test_exact_case(self):
        self.profile["utility"]["columns"]["time"]="Time"
        with self.assertRaisesRegex(ContractError,"exact physical"):
            self.run_snapshot()

    def test_injection_rejected(self):
        self.profile["process"]["table"]="process; DROP TABLE catalog"
        with self.assertRaises(ContractError):
            self.run_snapshot()

    def test_unknown_source_event_and_orphan(self):
        for assignment in ("source='OTHER'", "event='Start'", "product=7"):
            with sqlite3.connect(self.p) as db:
                db.execute("UPDATE process SET "+assignment+" WHERE id=1")
            with self.assertRaises(ContractError):
                self.run_snapshot()
            with sqlite3.connect(self.p) as db:
                db.execute("UPDATE process SET source='DEMO',event='ProcessSeen',product=1 WHERE id=1")

    def test_sqlserver_plan_parameterized_and_utility_no_fake_id(self):
        plan, params = select_plan(self.profile,"process",self.start,self.end,20,"sqlserver")
        self.assertIn("TOP (?)",plan)
        self.assertIn("[fixture].[process]",plan)
        self.assertIn("ORDER BY [time], [id]",plan)
        self.assertEqual(params,(21,"2026-11-01","2026-11-02"))
        plan, _ = select_plan(self.profile,"utility",self.start,self.end,20,"sqlserver")
        self.assertTrue(plan.endswith("ORDER BY [time]"))
        self.assertNotIn("rowid",plan.lower())

    def test_keyset_pages_with_tied_timestamps_and_overflow(self):
        from dashspec.lab_snapshot import read_sqlite_rows
        with sqlite3.connect(self.p) as db:
            db.execute("UPDATE process SET time='2026-11-01 08:00:00' WHERE id=2")
        before=[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)]
        result=read_sqlite_rows(self.profile,self.p,self.u,self.start,self.end,2)
        self.assertEqual([r["id"] for r in result[1]],[1,2])
        for size in (1,2,10):
            self.assertEqual(result,read_sqlite_rows(self.profile,self.p,self.u,self.start,self.end,2,process_page_size=size))
        with self.assertRaisesRegex(ContractError,"row cap"):
            read_sqlite_rows(self.profile,self.p,self.u,self.start,self.end,1,process_page_size=1)
        self.assertEqual(before,[hashlib.sha256(p.read_bytes()).digest() for p in (self.p,self.u)])

    def test_keyset_plan_parameterized_for_three_dialects(self):
        from datetime import datetime
        cursor="2026-11-01 08:00:00"
        for dialect,stamp in (("sqlite",cursor),("sqlserver",cursor),("postgresql",datetime.fromisoformat(cursor))):
            sql,params=select_plan(self.profile,"process",self.start,self.end,3,dialect,after=(stamp,1))
            self.assertIn(" OR ",sql)
            self.assertNotIn(cursor,sql)
            self.assertEqual(params[-3:] if dialect=="sqlserver" else params[-4:-1],(stamp,stamp,1))
        with self.assertRaises(ContractError):
            select_plan(self.profile,"utility",self.start,self.end,3,after=(cursor,1))

    def test_window_and_scope(self):
        with self.assertRaises(ContractError):
            snapshot(self.profile,self.p,self.u,self.end,self.start)
        self.profile["scope"]="production"
        with self.assertRaises(ContractError):
            self.run_snapshot()

    def test_no_stable_key(self):
        with sqlite3.connect(self.p) as db:
            db.executescript("ALTER TABLE process RENAME TO old; CREATE TABLE process AS SELECT * FROM old;")
        with self.assertRaisesRegex(ContractError,"stable key"):
            self.run_snapshot()


if __name__ == "__main__":
    unittest.main()
