from datetime import date
from pathlib import Path
import hashlib
import sqlite3
import unittest

from dashspec.core import ContractError
from dashspec.lab_batch import create_queue,queue_status,run_next,run_queue,export_queue,handoff_queue
from dashspec.lab_quality import quality_report
from dashspec.lab_snapshot import snapshot
from dashspec.lab_sync import refresh_cache
import test_lab_sync

D=lambda day:date(2026,11,day)

class BatchTests(unittest.TestCase):
    def setUp(self):
        self.fixture=test_lab_sync.SyncTests();self.fixture.setUp();self.addCleanup(self.fixture.doCleanups)
        self.p,self.u,self.profile,self.identity,self.reader=(self.fixture.p,self.fixture.u,self.fixture.profile,self.fixture.identity,self.fixture.reader)
        self.queue=self.fixture.root/"batch.sqlite"
    def init(self,cap=1):
        q=quality_report(self.profile,D(1),D(3),"sqlite",process_file=self.p,utility_file=self.u,batch_cap=cap)
        return create_queue(self.queue,self.identity,q)
    def test_actual_pause_resume_and_export_equivalence(self):
        before=[hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.p,self.u)]
        self.assertEqual(self.init()["batches_total"],2)
        one=run_queue(self.queue,self.identity,self.reader)
        self.assertEqual((one["status"],one["checkpoint"],one["process_rows"]),("PAUSED","2026-11-02",1))
        with self.assertRaises(ContractError):export_queue(self.queue,self.identity)
        two=run_queue(self.queue,self.identity,self.reader,max_batches=5)
        self.assertEqual((two["status"],two["checkpoint"],two["process_rows"],two["utility_rows"]),("COMPLETE","2026-11-03",2,1))
        self.assertEqual(export_queue(self.queue,self.identity),snapshot(self.profile,self.p,self.u,D(1),D(3)))
        calls=len(self.fixture.calls);self.assertEqual(run_next(self.queue,self.identity,self.reader)["status"],"COMPLETE")
        self.assertEqual(len(self.fixture.calls),calls)
        self.assertEqual(before,[hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.p,self.u)])
    def test_failure_blocks_until_explicit_retry(self):
        self.init();one=run_next(self.queue,self.identity,self.reader)
        def fail(*_):raise RuntimeError("private details")
        blocked=run_next(self.queue,self.identity,fail)
        self.assertEqual((blocked["status"],blocked["checkpoint"],blocked["last_error_category"]),("BLOCKED",one["checkpoint"],"source_read_failed"))
        self.assertEqual(blocked["process_rows"],1)
        self.assertEqual(run_next(self.queue,self.identity,self.reader),blocked)
        result=run_next(self.queue,self.identity,self.reader,retry_failed=True)
        self.assertEqual(result["status"],"COMPLETE");self.assertEqual(result["tasks"][1]["attempts"],2)
    def test_interrupted_transaction_is_resumable(self):
        self.init();one=queue_status(self.queue,self.identity)
        def interrupt(*_):raise KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):run_next(self.queue,self.identity,interrupt)
        self.assertEqual(queue_status(self.queue,self.identity),one)
        self.assertEqual(run_queue(self.queue,self.identity,self.reader,max_batches=2)["status"],"COMPLETE")
    def test_queue_and_snapshot_rollback_when_progress_write_fails(self):
        from unittest.mock import patch
        from dashspec import lab_batch
        self.init();before=queue_status(self.queue,self.identity)
        original=lab_batch._json
        def reject_progress(value):
            if isinstance(value,dict) and "tasks" in value and "events" in value:
                raise OSError("simulated write failure")
            return original(value)
        with patch.object(lab_batch,"_json",side_effect=reject_progress):
            with self.assertRaises(OSError):run_next(self.queue,self.identity,self.reader)
        self.assertEqual(queue_status(self.queue,self.identity),before)
        self.assertEqual(run_queue(self.queue,self.identity,self.reader,max_batches=2)["status"],"COMPLETE")
    def test_plan_count_changed_no_checkpoint(self):
        self.init()
        with sqlite3.connect(self.p) as db:
            db.execute("INSERT INTO process VALUES(3,'2026-11-01 12:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','1')")
        r=run_next(self.queue,self.identity,self.reader)
        # Real reader blocks over its cap before a count can be observed.
        self.assertEqual(r["status"],"BLOCKED");self.assertIsNone(r["checkpoint"])
        self.assertEqual(r["last_error_category"],"source_read_failed")
    def test_count_drift_and_catalog_drift_distinguished(self):
        self.init()
        self.assertEqual(run_next(self.queue,self.identity,lambda *_:([{"id":1}],[],[]))["last_error_category"],"plan_count_changed")
        self.assertEqual(run_next(self.queue,self.identity,self.reader,retry_failed=True)["status"],"PAUSED")
        with sqlite3.connect(self.p) as db:db.execute("UPDATE catalog SET name='DEMO Revised'")
        r=run_next(self.queue,self.identity,self.reader)
        self.assertEqual(r["last_error_category"],"catalog_changed")
        self.assertEqual(r["checkpoint"],"2026-11-02")
    def test_retry_ceiling_and_distinct_cache(self):
        self.init()
        def fail(*_):raise RuntimeError()
        for i in range(3):
            r=run_next(self.queue,self.identity,fail,retry_failed=True)
            self.assertEqual(r["tasks"][0]["attempts"],i+1)
        self.assertEqual(run_next(self.queue,self.identity,self.reader,retry_failed=True)["status"],"BLOCKED")
        self.assertEqual(self.fixture.calls,[])
        with self.assertRaises(ContractError):refresh_cache(self.queue,self.identity,self.reader,D(1),D(3))
        with self.assertRaises(FileExistsError):self.init()
    def test_identity_and_integrity_reject(self):
        self.init();run_next(self.queue,self.identity,self.reader)
        with self.assertRaises(ContractError):queue_status(self.queue,"different")
        with sqlite3.connect(self.queue) as db:
            db.execute("UPDATE snapshot_state SET payload=replace(payload,'demo_u','demo_x')")
        with self.assertRaises(ContractError):queue_status(self.queue,self.identity)
    def test_duplicate_event_key_across_batches_fails_closed(self):
        self.init();run_next(self.queue,self.identity,self.reader)
        def collide(lo,hi,cap):
            cat,p,u=self.reader(lo,hi,cap)
            return cat,[dict(p[0],id=1)],u
        r=run_next(self.queue,self.identity,collide)
        self.assertEqual(r["last_error_category"],"validation_failed");self.assertEqual(r["checkpoint"],"2026-11-02")

    def test_handoff_and_incremental_overlap_reuses_kernel(self):
        from dashspec.lab_sync import export_cache,status
        dest=self.fixture.root/"overlap.sqlite"
        self.init()
        with self.assertRaises(ContractError):handoff_queue(self.queue,self.identity,dest)
        self.assertFalse(dest.exists())
        run_queue(self.queue,self.identity,self.reader,max_batches=2)
        calls=len(self.fixture.calls)
        r=handoff_queue(self.queue,self.identity,dest)
        self.assertFalse(r["source_reread"]);self.assertEqual(r["checkpoint"],"2026-11-03")
        self.assertEqual(calls,len(self.fixture.calls))
        self.assertEqual(export_cache(dest,self.identity),export_queue(self.queue,self.identity))
        with self.assertRaises(FileExistsError):handoff_queue(self.queue,self.identity,dest)
        with sqlite3.connect(self.p) as db:
            db.execute("UPDATE process SET version='2' WHERE id=2")
            db.execute("INSERT INTO process VALUES(3,'2026-11-03 08:00:00',1,'demo_u','DEMO-PC','DEMO','ProcessSeen','2')")
        _,_,info=refresh_cache(dest,self.identity,self.reader,D(1),D(4),overlap=1)
        self.assertEqual(info["changed_process_rows"],1)
        self.assertEqual(status(dest,self.identity)["checkpoint"],"2026-11-04")
        self.assertEqual(export_cache(dest,self.identity),snapshot(self.profile,self.p,self.u,D(1),D(4)))
        self.assertEqual(queue_status(self.queue,self.identity)["checkpoint"],"2026-11-03")
    def test_two_workers_share_atomic_queue(self):
        from threading import Thread,Barrier
        self.init();gate=Barrier(2);results=[]
        def worker():
            gate.wait();results.append(run_next(self.queue,self.identity,self.reader)["status"])
        threads=[Thread(target=worker) for _ in range(2)]
        for t in threads:t.start()
        for t in threads:t.join(6)
        self.assertCountEqual(results,["PAUSED","COMPLETE"])
        self.assertEqual(queue_status(self.queue,self.identity)["process_rows"],2)
        self.assertEqual(len(self.fixture.calls),2)
