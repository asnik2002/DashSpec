"""M12/T10/T12 fixture late revision and bounded cache regressions."""
from datetime import datetime,timedelta,timezone,date
from copy import deepcopy
import unittest
from dashspec.poll_aggregate_cache import PollAggregateCache
from dashspec.source_adapters import normalize_poll
from dashspec.core import ContractError
from dashspec.intervals import estimate_poll_presence
from dashspec.batch import apply_fixture_batch, empty_fixture_state

BASE=datetime(2026,12,23,tzinfo=timezone.utc)
D1=BASE+timedelta(days=1)
D2=BASE+timedelta(days=2)
D3=BASE+timedelta(days=3)
P0=D3+timedelta(hours=10)
P1=P0+timedelta(minutes=5)
P2=P1+timedelta(minutes=5)
def poll(key,end,received=P0,revision=1,user="fixture-user",computer="fixture-pc",cpu=0,stable=True, status="awaiting_close"):
    local=end.astimezone(timezone.utc).replace(tzinfo=None).isoformat()
    r=normalize_poll(dict(user_name=user,computer_name=computer,executable_name="fixture.exe",
                            sample_time=local,cpu_percent=cpu),timezone_name="UTC",received_at=received,
                     fixture=True,source_record_id=key if stable else None)
    return dict(r,revision=revision,day_status=status)

def cache(**kw):
    return PollAggregateCache(**dict(dict(scope_id="fixture-product",filter_version="fixture-filter-v1",
             max_window_days=366,max_cache_entries=20),**kw))

class IncrementalPollCacheTests(unittest.TestCase):
    def test_late_gap_bridge_only_touches_day_and_dependent_week(self):
        c=cache()
        rows=[poll("a",BASE+timedelta(minutes=25)),poll("b",BASE+timedelta(minutes=35)),
              poll("c",D1+timedelta(minutes=5))]
        self.assertEqual(c.publish(rows,as_of=P0),(BASE.date(),D1.date()))
        a=c.query(BASE,D1,as_of=P0)
        b=c.query(D1,D2,as_of=P0)
        week=c.query(BASE,D3,as_of=P0)
        self.assertEqual(c.calculations,3)
        self.assertEqual(len(a["estimate"]["sessions"]),2)
        late=poll("late",BASE+timedelta(minutes=30),received=P1,status="corrected")
        self.assertEqual(c.publish([late],as_of=P1),(BASE.date(),))
        self.assertEqual(c.query(D1,D2,as_of=P1)["estimate"],b["estimate"])
        self.assertEqual(c.calculations,3)
        revised=c.query(BASE,D1,as_of=P1)
        self.assertEqual((revised["estimate"]["device_minutes"],len(revised["estimate"]["sessions"])),(15,1))
        self.assertEqual(c.calculations,4)
        newweek=c.query(BASE,D3,as_of=P1)
        self.assertEqual(newweek["estimate"],estimate_poll_presence(rows+[late]))
        self.assertEqual(c.calculations,5)
        self.assertEqual(c.query(BASE,D1,as_of=P0),a)
        self.assertEqual(c.query(BASE,D3,as_of=P0),week)
        self.assertEqual(c.calculations,5)

    def test_stable_revision_relocates_across_two_day_partitions(self):
        c=cache()
        old=poll("stable",D1)
        c.publish([old],as_of=P0)
        self.assertEqual(c.query(BASE,D1,as_of=P0)["estimate"]["device_minutes"],5)
        self.assertIsNone(c.query(D1,D2,as_of=P0)["estimate"]["device_minutes"])
        new=poll("stable",D1+timedelta(minutes=5),received=P1,revision=2,status="corrected")
        self.assertEqual(c.publish([new],as_of=P1),(BASE.date(),D1.date()))
        self.assertIsNone(c.query(BASE,D1,as_of=P1)["estimate"]["device_minutes"])
        self.assertEqual(c.query(D1,D2,as_of=P1)["estimate"]["device_minutes"],5)
        self.assertEqual(c.query(BASE,D1,as_of=P0)["estimate"]["device_minutes"],5)

    def test_midnight_and_pc_vdi_union_not_daily_session_sum(self):
        c=cache()
        rows=[poll("a",D1),poll("b",D1+timedelta(minutes=5)),
              poll("vdi",D1+timedelta(minutes=5),computer="fixture-vdi")]
        c.publish(rows,as_of=P0)
        a,b=c.query(BASE,D1,as_of=P0),c.query(D1,D2,as_of=P0)
        both=c.query(BASE,D2,as_of=P0)
        self.assertEqual((a["estimate"]["device_minutes"],b["estimate"]["device_minutes"]),(5,10))
        self.assertEqual((both["estimate"]["device_minutes"],both["estimate"]["user_minutes"],len(both["estimate"]["sessions"])),(15,10,2))
        self.assertEqual(both["estimate"],estimate_poll_presence(rows))

    def test_idempotent_replay_and_atomic_rejection(self):
        c=cache()
        a=poll("a",BASE+timedelta(minutes=5))
        c.publish([a],as_of=P0)
        out=c.query(BASE,D1,as_of=P0)
        self.assertEqual(c.publish([deepcopy(a),a],as_of=P0),())
        changed=poll("a",BASE+timedelta(minutes=5),received=P1,cpu=10)
        good=poll("b",BASE+timedelta(minutes=10),received=P1)
        for bad in (changed,dict(good,channel_id="GUARD"),dict(good,received_at_utc=P2),
                    dict(good,revision=True)):
            with self.subTest(bad=bad),self.assertRaises(ContractError):
                c.publish([good,bad],as_of=P1)
        with self.assertRaises(ContractError): c.query(BASE,D1,as_of=P1)
        self.assertEqual(c.query(BASE,D1,as_of=P0)["estimate"],out["estimate"])
        self.assertEqual(c.calculations,1)
        self.assertEqual(c.publish([good],as_of=P1),(BASE.date(),))

    def test_provisional_key_relocation_and_stale_selection_rejected(self):
        c=cache()
        a=poll("ignored",BASE+timedelta(minutes=25),stable=False)
        c.publish([a],as_of=P0)
        moved=poll("ignored",BASE+timedelta(minutes=30),received=P1,revision=2,stable=False)
        with self.assertRaises(ContractError):
            c.publish([dict(moved,event_key=a["event_key"])],as_of=P1)
        correction=poll("ignored",BASE+timedelta(minutes=25),received=P1,revision=2,cpu=1,stable=False)
        c.publish([correction],as_of=P1)
        with self.assertRaises(ContractError): c.publish([a],as_of=P2)
        with self.assertRaises(ContractError): c.publish([],as_of=P0)

    def test_consume_explicitly_selected_committed_batch_revisions(self):
        c=cache()
        a=poll("a",BASE+timedelta(minutes=5))
        a.pop("revision")
        def ingest(state,row,n,before,after,complete=True):
            return apply_fixture_batch(state,batch_id=f"00000000-0000-4000-8000-{n:012}",
               source="SRC-POLL",channel="POLL",cursor_before=before,cursor_after=after,
               rows=[row],complete=complete)
        state,evidence=ingest(empty_fixture_state(),a,1,None,"fixture-page1")
        key=("SRC-POLL","POLL",a["event_key"])
        self.assertEqual(evidence["evidence"][0]["revision"],1)
        c.publish([state["revisions"][key][0]],as_of=P0)
        corrected=poll("a",BASE+timedelta(minutes=10),received=P1,revision=2)
        corrected.pop("revision")
        failed,evidence=ingest(state,corrected,2,"fixture-page1","fixture-page2",False)
        self.assertFalse(evidence["evidence"])
        self.assertEqual(len(failed["revisions"][key]),1)
        with self.assertRaises(ContractError): c.query(BASE,D1,as_of=P1)
        self.assertEqual(c.query(BASE,D1,as_of=P0)["estimate"]["sessions"][0]["end"],BASE+timedelta(minutes=5))
        state,evidence=ingest(failed,corrected,3,"fixture-page1","fixture-page2")
        self.assertEqual(evidence["evidence"][0]["revision"],2)
        c.publish([state["revisions"][key][1]],as_of=P1)
        self.assertEqual(c.query(BASE,D1,as_of=P1)["estimate"]["sessions"][0]["end"],BASE+timedelta(minutes=10))
        self.assertEqual(c.query(BASE,D1,as_of=P0)["estimate"]["sessions"][0]["end"],BASE+timedelta(minutes=5))

    def test_bounds_unknown_and_copy_isolation(self):
        c=cache(max_window_days=2,max_cache_entries=1)
        a=poll("a",BASE+timedelta(minutes=5),status="provisional")
        c.publish([a],as_of=P0)
        a["normalized"]["user_name"]="fixture-mutated-input"
        result=c.query(BASE,D1,as_of=P0)
        self.assertEqual(result["estimate"]["sessions"][0]["identity"][0],"fixture-user")
        result["estimate"]["sessions"].clear()
        self.assertEqual(len(c.query(BASE,D1,as_of=P0)["estimate"]["sessions"]),1)
        self.assertIsNone(c.query(D1,D2,as_of=P0)["estimate"]["device_minutes"])
        self.assertEqual(c.calculations,2)
        self.assertEqual(c.query(BASE,D1,as_of=P0)["estimate"]["device_minutes"],5)
        self.assertEqual(c.calculations,3)
        with self.assertRaises(ContractError): c.query(BASE,D3,as_of=P0)
        with self.assertRaises(ContractError): c.query(BASE+timedelta(minutes=1),D1,as_of=P0)
        with self.assertRaises(ContractError): c.query(BASE,D1,as_of=BASE)
        with self.assertRaises(ContractError): cache(max_cache_entries=0)
        with self.assertRaises(ContractError): c.query(BASE,D1,as_of=P1)
        self.assertEqual(c.publish([],as_of=P1),())
        self.assertEqual(c.query(BASE,D1,as_of=P1)["estimate"]["device_minutes"],5)
