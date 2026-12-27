"""P0 fixture regression: read planning, normalized POLL admission, restored jobs."""
from copy import deepcopy
from dataclasses import replace
from datetime import datetime, tzinfo
from zoneinfo import ZoneInfo
import unittest
import test_integrations_broker
from test_ingest_quality import batch, poll
from test_platform import make, acquire, seconds
from dashspec.agent_read import plan_agent_page
from dashspec.batch import empty_fixture_state
from dashspec.core import ContractError
from dashspec.jobs import checkpoint, recover, status_snapshot


class ReadIntegrity(unittest.TestCase):
    def setUp(self):
        helper = test_integrations_broker.AgentReadTests()
        helper.setUp()
        self.mapping, self.start, self.end = helper.m, helper.a, helper.b

    def plan(self, **kw):
        return plan_agent_page(**(dict(mapping=self.mapping,start=self.start,end=self.end,limit=10)|kw))

    def test_malformed_mapping_rejected(self):
        for columns in (None, (("user_name",),)*5, (([], "u"),)*5,
                        [list(pair) for pair in self.mapping.columns]):
            with self.subTest(columns=columns), self.assertRaises(ContractError):
                self.plan(mapping=replace(self.mapping,columns=columns))

    def test_timezone_fold_order_and_cursor(self):
        zone=ZoneInfo("America/New_York")
        start=datetime(2026,11,1,1,45,tzinfo=zone,fold=0)
        end=datetime(2026,11,1,1,15,tzinfo=zone,fold=1)
        cursor=datetime(2026,11,1,1,0,tzinfo=zone,fold=1)
        plan=self.plan(start=start,end=end,after=(cursor,"fixture-key"))
        self.assertEqual(plan["parameters"],(10,start,end,cursor,cursor,"fixture-key"))
        with self.assertRaises(ContractError):
            self.plan(start=end,end=start)
        with self.assertRaises(ContractError):
            self.plan(start=start,end=end,after=(cursor.replace(fold=0),"fixture-key"))

    def test_unknown_timezone_and_invalid_cursor(self):
        class UnknownOffset(tzinfo):
            def utcoffset(self,dt): return None
        with self.assertRaises(ContractError):
            self.plan(start=self.start.replace(tzinfo=UnknownOffset()),end=self.end)
        for value in ("", "  ", "\ud800", True, None):
            with self.subTest(value=repr(value)), self.assertRaises(ContractError):
                self.plan(after=(self.start,value))


class BatchIntegrity(unittest.TestCase):
    def test_first_revision_forged_digest_or_group_rejected_atomically(self):
        row=poll(0)
        for changes in (dict(content_hash="0"*64),dict(event_key="1"*64),
                        dict(source_record_id="fixture-forged"),dict(key_kind="snapshot"),
                        dict(normalized=None),dict(event_time_utc="")):
            state=empty_fixture_state()
            with self.subTest(changes=changes), self.assertRaises(ContractError):
                batch(state,1,[row,dict(row,**changes)])
            self.assertEqual(state,empty_fixture_state())

    def test_forged_payload_cannot_advance_cursor(self):
        state,_=batch(empty_fixture_state(),1,[poll(0)])
        before=deepcopy(state)
        row=poll(10)
        row["normalized"]["cpu_percent"]="99.0000"
        with self.assertRaises(ContractError):
            batch(state,2,[row],before="token1",after="token2")
        self.assertEqual(state,before)
        result,info=batch(state,2,[poll(10)],before="token1",after="token2")
        self.assertEqual(info["evidence"][0]["revision"],2)
        self.assertEqual(result["cursors"][("SRC-POLL","POLL")],"token2")

    def test_noniterable_batch_inputs(self):
        for rows,rejected in ((None,()),([poll(0)],None)):
            with self.assertRaises(ContractError):
                batch(empty_fixture_state(),1,rows,rejected=rejected)


class RestoreIntegrity(unittest.TestCase):
    def setUp(self):
        queue,self.queued=make()
        _,self.running=acquire(queue)

    def test_restored_ineligible_queue_and_invalid_leases(self):
        for job in (replace(self.queued,attempt=2,fence=2),
                    replace(self.queued,cancellation_requested=True),
                    replace(self.queued,worker="fixture-worker"),
                    replace(self.running,lease_until=None),
                    replace(self.running,lease_until=seconds(0)),
                    replace(self.running,fence=0),
                    replace(self.running,attempt=True),
                    replace(self.running,status="unknown")):
            with self.subTest(job=job), self.assertRaises(ContractError):
                acquire((job,),seconds(1))
            with self.assertRaises(ContractError):
                recover(job,seconds(1))

    def test_corrupt_checkpoint_receipts_fail_before_recovery_or_export(self):
        good=checkpoint(self.running,worker=self.running.worker,fence=self.running.fence,
                        now=seconds(1),cursor="page1",progress=.5,effect_key="receipt1")
        for job in (replace(good,cursor="page2"),replace(good,progress=.9),
                    replace(good,effects=good.effects+good.effects),
                    replace(good,effects=(("receipt1","page1",float("nan")),)),
                    replace(good,status="completed",worker=None,lease_until=None)):
            with self.subTest(job=job), self.assertRaises(ContractError):
                status_snapshot(job)
            with self.assertRaises(ContractError):
                recover(job,seconds(10))
        recovered=recover(good,seconds(10))
        self.assertEqual((recovered.status,recovered.cursor,recovered.progress),("queued","page1",.5))
        self.assertEqual(status_snapshot(recovered)["cursor"],"page1")
