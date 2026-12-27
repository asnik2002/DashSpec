"""Fixture M05/M24 semantic admission and source-isolated health history."""
from copy import deepcopy
from datetime import datetime,timedelta,timezone
from hashlib import sha256
import json
import unittest
from test_ingest_quality import poll,batch,NOW
from test_platform import verify_contract
from dashspec.batch import empty_fixture_state
from dashspec.core import ContractError
from dashspec.diagnostics import fixture_source_health_history

POLL=("SRC-POLL","POLL")
GUARD=("SRC-GUARD","GUARD")
COUNT=("SRC-SESS","SESS-COUNT")
FLEX=("SRC-SESS","SESS-FLEX")
POLICY={POLL:300,GUARD:30,COUNT:60,FLEX:60}

def clock(seconds):
    return NOW+timedelta(seconds=seconds)

def attempt(n,scope=POLL,at=0,*,complete=True,event=None,backlog=None,error=None):
    return dict(data_mode="fixture",attempt_id=f"00000000-0000-4000-8000-{n:012}",
        source_id=scope[0],channel_id=scope[1],completed_at=clock(at),complete=complete,
        last_event=None if event is None else clock(event),backlog=backlog,error_category=error)

def history(rows,at=0):
    result=fixture_source_health_history(rows,now=clock(at),max_lag_by_scope=POLICY)
    for r in result:verify_contract("C-11",r)
    return {(r["source_id"],r["channel_id"]):r for r in result}

def stamp(t):
    return t.isoformat().replace("+00:00","Z")

class HealthHistoryTests(unittest.TestCase):
    def test_empty_policy_channels_unknown_not_zero(self):
        result=history([])
        self.assertEqual(set(result),set(POLICY))
        for r in result.values():
            self.assertEqual((r["status"],r["last_success"],r["lag_seconds"],r["backlog"]),("unknown",None,None,None))

    def test_failed_channel_does_not_move_success_or_stop_other_sources(self):
        prefix=[attempt(1,at=-40,event=-70,backlog=0),
                attempt(2,GUARD,-10,event=-15,backlog=0),
                attempt(3,FLEX,-10,event=-20,backlog=0),
                attempt(4,COUNT,-10,event=-20,backlog=0)]
        fail=attempt(5,at=0,complete=False,error="unavailable",backlog=2)
        failed=history(prefix+[fail])
        self.assertEqual((failed[POLL]["status"],failed[POLL]["last_success"],failed[POLL]["lag_seconds"],failed[POLL]["backlog"]),
                         ("unavailable",stamp(clock(-40)),70,2))
        self.assertTrue(all(failed[s]["status"]=="healthy" for s in (GUARD,COUNT,FLEX)))
        recover=attempt(6,at=20,event=10,backlog=0)
        after=history(prefix+[fail,recover],20)
        self.assertEqual((after[POLL]["status"],after[POLL]["last_success"],after[POLL]["lag_seconds"],after[POLL]["error_category"]),
                         ("healthy",stamp(clock(20)),10,None))
        self.assertEqual(history(prefix+[fail,recover]),failed)

    def test_complete_empty_refreshes_success_not_event_and_late_rows_never_move_watermark_backwards(self):
        first=attempt(1,at=-10,event=-20,backlog=0)
        late=attempt(2,at=10,event=-100,backlog=0)
        empty=attempt(3,at=350,backlog=0)
        r=history([first,late],10)[POLL]
        self.assertEqual(r["lag_seconds"],30)
        stale=history([empty,late,first],350)[POLL]
        self.assertEqual((stale["last_success"],stale["lag_seconds"],stale["status"]),(stamp(clock(350)),370,"degraded"))
        unknown=history([empty],350)[POLL]
        self.assertEqual((unknown["status"],unknown["lag_seconds"],unknown["backlog"]),("unknown",None,0))

    def test_exact_replay_and_order_independence(self):
        a,b=attempt(1,at=-15,event=-20),attempt(2,at=0,event=-5)
        self.assertEqual(history([a,b]),history([b,a,a]))
        with self.assertRaises(ContractError):history([a,dict(a,backlog=3)])
        with self.assertRaises(ContractError):history([a,dict(a,attempt_id=b["attempt_id"])])

    def test_reject_inconsistent_receipts_and_unapproved_payload(self):
        good=attempt(1,event=-5)
        for bad in (dict(good,complete=False,error_category="timeout"),
                    dict(good,complete=True,error_category="unavailable"),
                    dict(good,complete=False,last_event=None,error_category=None),
                    dict(good,last_event=clock(1)),
                    dict(good,backlog=True),dict(good,attempt_id="raw-error-data"),
                    dict(good,data_mode="observed"),dict(good,source_id="SRC-GUARD"),
                    dict(good,extra_payload="fixture-private")):
            with self.subTest(bad=bad),self.assertRaises(ContractError):history([bad])
        for policy in ({}, {POLL:True}, {GUARD:-1}, {("SRC-POLL","GUARD"):10}):
            with self.assertRaises(ContractError):fixture_source_health_history([],now=NOW,max_lag_by_scope=policy)

    def test_no_raw_payload_or_correlation_in_c11(self):
        item=attempt(1,event=-5)
        result=history([item])
        text=json.dumps(list(result.values()))
        self.assertNotIn(item["attempt_id"],text)
        self.assertNotIn("last_event",result[POLL])
        self.assertEqual(item,attempt(1,event=-5))

def rehash(row):
    row["content_hash"]=sha256(json.dumps([row["event_time_utc"],row["normalized"]],sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
    return row

class PollSemanticAdmission(unittest.TestCase):
    def test_self_consistent_hash_does_not_authorize_forged_semantics(self):
        row=poll(0)
        for changes in (dict(cpu_percent="999.0000"),dict(cpu_percent="0"),
                        dict(source_offset_minutes=180.0),dict(source_offset_minutes=0),
                        dict(sample_local="2026-12-26T10:05:00"),
                        dict(timezone_name="UTC"),dict(user_name="\nfixture-user")):
            forged=deepcopy(row);forged["normalized"].update(changes);rehash(forged)
            # Use stable-record identity where necessary to ensure the semantic check
            # is exercised even for a rehashed user name.
            forged["source_record_id"]="fixture-stable"
            forged["key_kind"]="source_record"
            forged["event_key"]=sha256(json.dumps(["SRC-POLL","POLL","fixture-stable"],separators=(",",":")).encode()).hexdigest()
            state=empty_fixture_state()
            with self.subTest(changes=changes),self.assertRaises(ContractError):batch(state,1,[forged])
            self.assertEqual(state,empty_fixture_state())

    def test_receipt_day_and_modification_metadata_checked_before_mutation(self):
        row=poll(0)
        for changes in (dict(received_at_utc="2026-12-26T06:59:59Z"),dict(received_at_utc="bad"),
                        dict(business_day="2026-12-25"),dict(day_status="closed"),
                        dict(source_modified_at_utc="2026-12-26T13:00:00Z"),
                        dict(source_modified_at_utc="2026-12-26T12:00:00+00:00")):
            state=empty_fixture_state()
            with self.subTest(changes=changes),self.assertRaises(ContractError):batch(state,1,[dict(row,**changes)])
            self.assertEqual(state,empty_fixture_state())

    def test_late_a_b_a_preserves_distinct_revisions_and_replay(self):
        rows=[dict(poll(cpu),source_modified_at_utc=stamp(clock(-30+i*10))) for i,cpu in enumerate((0,1,0))]
        state=empty_fixture_state(); cursor=None
        for i,row in enumerate(rows,1):
            newcursor=f"token-{i}"
            state,result=batch(state,i,[row],before=cursor,after=newcursor)
            self.assertEqual(result["evidence"][0]["revision"],i)
            cursor=newcursor
        revisions=next(iter(state["revisions"].values()))
        self.assertEqual(len(revisions),3)
        self.assertEqual(revisions[0]["content_hash"],revisions[2]["content_hash"])
        again,result=batch(state,3,[rows[2]],before="token-2",after="token-3")
        self.assertEqual(again,state)
        self.assertEqual(result["evidence"][0]["revision"],3)
