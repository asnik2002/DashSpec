from datetime import date
import sqlite3
from pathlib import Path
import tempfile
import unittest
from dashspec.core import ContractError
from dashspec.lab_snapshot import FIELDS,read_sqlite_rows,snapshot
from dashspec.lab_sync import binding,refresh_cache,status,export_cache

D=lambda day:date(2026,11,day)

class SyncTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.p=self.root/"p.sqlite";self.u=self.root/"u.sqlite";self.cache=self.root/"cache.sqlite"
        self.profile={"scope":"synthetic-lab",**{k:{"schema":"fixture","table":k,"columns":{v:v for v in f}} for k,f in FIELDS.items()}}
        with sqlite3.connect(self.p) as c:
            c.executescript("""
             CREATE TABLE catalog(id INTEGER PRIMARY KEY,name TEXT,[group] TEXT,purchased INTEGER);
             INSERT INTO catalog VALUES(1,'DEMO CAD','cad',NULL);
             CREATE TABLE process(id INTEGER PRIMARY KEY,time TEXT,product INTEGER,user TEXT,device TEXT,source TEXT,event TEXT,version TEXT);
             INSERT INTO process VALUES(1,'2026-11-01 08:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','1'),
             (2,'2026-11-02 08:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','1');
            """)
        with sqlite3.connect(self.u) as c:
            c.executescript("""
             CREATE TABLE utility(time TEXT,product TEXT,user TEXT,device TEXT,form TEXT,function TEXT,project TEXT,role TEXT,location TEXT,version TEXT,delta INTEGER);
             INSERT INTO utility VALUES('2026-11-02 09:00:00','DEMO CAD','demo_u','DEMO-PC','f','fn','p','r','l','1',NULL);
            """)
        self.identity=binding(self.profile,["sqlite",str(self.p),str(self.u)])
        self.calls=[]
    def reader(self,start,end,limit):
        self.calls.append((start,end))
        return read_sqlite_rows(self.profile,self.p,self.u,start,end,limit)
    def sync(self,end,**opts):
        return refresh_cache(self.cache,self.identity,self.reader,D(1),end,**opts)
    def test_overlap_late_changed_and_utility_multiset(self):
        self.sync(D(3))
        with sqlite3.connect(self.p) as c:
            c.execute("UPDATE process SET version='2' WHERE id=2")
            c.execute("INSERT INTO process VALUES(3,'2026-11-02 08:05:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','2')")
            c.execute("INSERT INTO process VALUES(4,'2026-11-03 08:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','2')")
        with sqlite3.connect(self.u) as c:c.execute("INSERT INTO utility SELECT * FROM utility")
        fixture,summary,info=self.sync(D(4),overlap=1)
        self.assertEqual(self.calls[-1],(D(2),D(4)))
        self.assertEqual((info["late_process_rows"],info["changed_process_rows"],info["new_days"]),(1,1,1))
        self.assertEqual(info["utility_overlap_added_occurrences"],1)
        self.assertEqual(summary["source_rows"]["utility"],2)
        self.assertEqual((fixture,summary),export_cache(self.cache,self.identity))
        self.assertEqual((fixture,summary),snapshot(self.profile,self.p,self.u,D(1),D(4)))
        again=self.sync(D(4),overlap=2)
        self.assertEqual(again[:2],(fixture,summary))
        self.assertEqual(again[2]["late_process_rows"],0)
        self.assertEqual(again[2]["changed_process_rows"],0)
    def test_failure_preserves_checkpoint_and_export(self):
        baseline=self.sync(D(3))[:2]
        def fail(*_):raise RuntimeError("private source credentials")
        with self.assertRaises(RuntimeError):refresh_cache(self.cache,self.identity,fail,D(1),D(4))
        s=status(self.cache,self.identity)
        self.assertEqual(s["checkpoint"],"2026-11-03")
        self.assertEqual(s["last_attempt"],"failed")
        self.assertEqual(export_cache(self.cache,self.identity),baseline)
        self.assertNotIn("private",str(s))
        self.sync(D(4))
        self.assertEqual(status(self.cache,self.identity)["checkpoint"],"2026-11-04")
    def test_moved_key_outside_overlap_fails_closed(self):
        baseline=self.sync(D(3))[:2]
        with sqlite3.connect(self.p) as c:c.execute("UPDATE process SET time='2026-11-03 08:00:00' WHERE id=1")
        with self.assertRaisesRegex(ContractError,"duplicate stable"):
            self.sync(D(4),overlap=1)
        self.assertEqual(export_cache(self.cache,self.identity),baseline)
        _,_,s=self.sync(D(4),overlap=3)
        self.assertEqual(s["changed_process_rows"],1)
    def test_missing_observations_not_deletion_claim(self):
        self.sync(D(3))
        with sqlite3.connect(self.p) as c:c.execute("DELETE FROM process WHERE id=2")
        _,summary,s=self.sync(D(3),overlap=1)
        self.assertEqual(s["absent_process_rows"],1)
        self.assertEqual(summary["source_rows"]["process"],1)
        self.assertEqual(status(self.cache,self.identity)["source_completeness"],"unverified")
    def test_binding_invalid_cache_and_gap(self):
        self.sync(D(3))
        with self.assertRaises(ContractError):status(self.cache,"other")
        with self.assertRaises(ContractError):refresh_cache(self.cache,self.identity,self.reader,D(4),D(5))
        with self.assertRaises(ContractError):refresh_cache(self.p,self.identity,self.reader,D(1),D(3))
        self.assertEqual(status(self.cache,self.identity)["checkpoint"],"2026-11-03")
    def test_bounded_retry_only_temporary(self):
        n=[];delays=[]
        def flaky(*args):
            n.append(1)
            if len(n)==1:
                e=sqlite3.OperationalError("locked");e.sqlite_errorcode=sqlite3.SQLITE_BUSY;raise e
            return self.reader(*args)
        result=refresh_cache(self.cache,self.identity,flaky,D(1),D(3),retries=2,sleep=delays.append)
        self.assertEqual(result[2]["read_attempts"],2);self.assertEqual(delays,[1])
        with self.assertRaises(ContractError):refresh_cache(self.cache,self.identity,self.reader,D(1),D(4),retries=3)
    def test_cache_limit_initial_and_retained(self):
        self.sync(D(3),limit=2)
        with sqlite3.connect(self.p) as c:c.execute("INSERT INTO process VALUES(3,'2026-11-03 08:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','1')")
        with self.assertRaisesRegex(ContractError,"retained cache row cap"):
            self.sync(D(4),overlap=1,limit=2)
        self.assertEqual(status(self.cache,self.identity)["checkpoint"],"2026-11-03")

if __name__=="__main__":unittest.main()
