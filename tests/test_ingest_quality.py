from datetime import datetime, date, time, timedelta, timezone
from pathlib import Path
import sys
import unittest
from copy import deepcopy
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.core import ContractError
from dashspec.source_adapters import normalize_poll
from dashspec.batch import empty_fixture_state, apply_fixture_batch
from dashspec.intervals import summarize_intervals, observed_poll_points
from dashspec.quality import day_revision, resolve

NOW=datetime(2026,12,26,12,tzinfo=timezone.utc)
def poll(cpu):
    return normalize_poll(dict(user_name="fixture-user",computer_name="fixture-pc",
                               executable_name="fixture.exe",sample_time="2026-12-26T10:00:00",cpu_percent=cpu),
                          timezone_name="Europe/Moscow",received_at=NOW,fixture=True)
def batch(state, i, rows, before=None, after="token1", **kwargs):
    return apply_fixture_batch(state,batch_id=f"00000000-0000-4000-8000-{i:012}",source="SRC-POLL",
                               channel="POLL",cursor_before=before,cursor_after=after,rows=rows,**kwargs)

class BatchTests(unittest.TestCase):
    def test_duplicate_evidence_and_overlap(self):
        state=empty_fixture_state(); row=poll(0)
        a,r=batch(state,1,[row,row]); self.assertEqual(r["evidence"][0]["occurrence_count"],2)
        replay,_=batch(a,1,[row,row]); self.assertEqual(a,replay)
        b,r=batch(a,2,[row],before="token1",after="token2")
        self.assertEqual(len(next(iter(b["revisions"].values()))),1)
        self.assertEqual(r["evidence"][0]["occurrence_count"],1)
        self.assertFalse(state["revisions"])
    def test_conflict_preserved_and_stale_cursor(self):
        a,_=batch(empty_fixture_state(),1,[poll(0)])
        b,r=batch(a,2,[poll(10)],before="token1")
        self.assertEqual(len(next(iter(b["revisions"].values()))),2)
        self.assertEqual(r["evidence"][0]["identity_quality"],"conflict")
        with self.assertRaises(ContractError):batch(b,3,[poll(0)])
        with self.assertRaises(ContractError):batch(b,1,[poll(10)])
    def test_partial_quarantine_and_retry(self):
        a,r=batch(empty_fixture_state(),1,[poll(0)],complete=False)
        self.assertFalse(a["cursors"]); self.assertFalse(a["revisions"])
        self.assertEqual(r["rejected_count"],1)
        b,r=batch(a,2,[poll(0)],rejected=[{"raw":{"cpu":"bad"},"reason":"invalid CPU","data_mode":"fixture"}])
        self.assertEqual(r["rejected_count"],1); self.assertEqual(b["cursors"][("SRC-POLL","POLL")],"token1")
    def test_preview_no_side_effect(self):
        a=empty_fixture_state(); b,r=batch(a,1,[poll(0)],preview=True)
        self.assertEqual(a,b); self.assertEqual(r["status"],"completed")
    def test_nonfixture_rejected(self):
        row=poll(0);row["data_mode"]="observed"
        with self.assertRaises(ContractError):batch(empty_fixture_state(),1,[row])
    def test_channels_isolated(self):
        state,_=batch(empty_fixture_state(),1,[poll(0)])
        other=dict(poll(0),source_id="SRC-SESS",channel_id="SESS-COUNT")
        new,_=apply_fixture_batch(state,batch_id="00000000-0000-4000-8000-000000000002",
                                 source="SRC-SESS",channel="SESS-COUNT",cursor_before=None,cursor_after="other",rows=[other])
        self.assertEqual(len(new["revisions"]),2)
        self.assertEqual(len(new["cursors"]),2)

def interval(identity, minutes1, minutes2):
    return {"data_mode":"fixture","kind":"confirmed_interval","interval_id":identity,
            "start":NOW+timedelta(minutes=minutes1),"end":NOW+timedelta(minutes=minutes2)}
class IntervalTests(unittest.TestCase):
    def test_overlap_arithmetic(self):
        a=interval("a",0,60);b=interval("b",30,90)
        r=summarize_intervals([a,b,a],NOW,NOW+timedelta(hours=2),complete_coverage=True)
        self.assertEqual((r["process_seconds"],r["union_seconds"],r["peak"],r["idle_seconds"]),(7200,5400,2,1800))
    def test_half_open_clipping(self):
        r=summarize_intervals([interval("a",-30,30),interval("b",30,90)],NOW,NOW+timedelta(hours=1),complete_coverage=True)
        self.assertEqual((r["process_seconds"],r["union_seconds"],r["peak"]),(3600,3600,1))
    def test_unknown_and_known_zero(self):
        unknown=summarize_intervals([],NOW,NOW+timedelta(hours=1),complete_coverage=False)
        zero=summarize_intervals([],NOW,NOW+timedelta(hours=1),complete_coverage=True)
        self.assertIsNone(unknown["process_seconds"]);self.assertEqual(zero["process_seconds"],0)
        r=summarize_intervals([interval("a",0,30)],NOW,NOW+timedelta(hours=1),complete_coverage=False)
        self.assertEqual(r["unknown_seconds"],1800); self.assertIsNone(r["idle_seconds"])
    def test_conflicting_identity(self):
        with self.assertRaises(ContractError):
            summarize_intervals([interval("a",0,30),interval("a",0,40)],NOW,NOW+timedelta(hours=1),complete_coverage=True)
    def test_poll_does_not_make_sessions(self):
        points=observed_poll_points([poll(0),poll(None)])
        self.assertEqual([p["cpu_percent"] for p in points],["0.0000",None])
        self.assertTrue(all(p["duration_seconds"] is None for p in points))

def revision(history=(),**kw):
    args=dict(source="SRC-POLL",channel="POLL",day=date(2026,12,25),timezone_name="Europe/Moscow",
              as_of=NOW,close_after=time(9),coverage=1,verified=True,has_problem=False,evidence_ref="fixture-v1")
    args.update(kw);return day_revision(history,**args)
class DayTests(unittest.TestCase):
    def test_today_always_provisional(self):
        self.assertEqual(revision(day=date(2026,12,26))[-1]["state"],"provisional")
    def test_no_automatic_close(self):
        self.assertEqual(revision(verified=False)[-1]["state"],"awaiting_close")
        self.assertEqual(revision(coverage=None)[-1]["state"],"incomplete")
        self.assertEqual(revision(as_of=NOW-timedelta(hours=8))[-1]["state"],"awaiting_close")
    def test_late_revision_history(self):
        a=revision(); self.assertEqual(a[-1]["state"],"closed")
        b=revision(a,as_of=NOW+timedelta(minutes=5),evidence_ref="fixture-v2",verified=False)
        self.assertEqual(b[-1]["state"],"awaiting_close");self.assertTrue(b[-1]["invalidate"])
        c=revision(b,as_of=NOW+timedelta(minutes=10),evidence_ref="fixture-v2")
        self.assertEqual(c[-1]["state"],"corrected");self.assertEqual(a[0]["state"],"closed")
        self.assertEqual(revision(c,as_of=NOW+timedelta(minutes=15),evidence_ref="fixture-v2"),c)

    def test_same_evidence_maturity_changes_invalidate(self):
        a=revision(); b=revision(a,as_of=NOW+timedelta(minutes=5),coverage=.75)
        self.assertEqual(b[-1]["state"],"incomplete"); self.assertTrue(b[-1]["invalidate"])
        c=revision(b,as_of=NOW+timedelta(minutes=10),coverage=1)
        self.assertEqual(c[-1]["state"],"corrected"); self.assertTrue(c[-1]["invalidate"])

TARGET=dict(product="fixture-product",metric="active_sessions",scope="fixture-pool",unit="session",
            semantics="same_scope_snapshot",definition_version="1",period="fixture-time-bucket",freshness_at=NOW)
ORDER=[("SRC-POLL","POLL"),("SRC-GUARD","GUARD"),("SRC-SESS","SESS-COUNT")]
def profile(mode="preferred-fallback",**kw):
    p=dict(product=TARGET["product"],metric=TARGET["metric"],scope=TARGET["scope"],
           revision=1,mode=mode,order=ORDER,max_lag_seconds=300,min_coverage=1)
    p.update(kw);return p
def observation(i,value,**kw):
    src,ch=ORDER[i]; row=dict(TARGET,source_id=src,channel_id=ch,value=value,data_mode="fixture",
                     observed_at=NOW,received_at=NOW,coverage=1,quality="confirmed",evidence_ref=f"fixture-{i}")
    row.update(kw);return row
class ResolutionTests(unittest.TestCase):
    def test_no_double_count(self):
        r=resolve(profile(),[observation(i,12) for i in range(3)],as_of=NOW,target=TARGET)
        self.assertEqual(r["value"],12);self.assertEqual(len(r["series"]),3)
    def test_zero_fresh_and_relative_unavailable(self):
        r=resolve(profile(),[observation(0,0),observation(1,2)],as_of=NOW,target=TARGET)
        self.assertEqual(r["value"],0);self.assertIsNone(r["deltas"][0]["relative_percent"])
    def test_strict_fallback_and_staleness(self):
        rows=[observation(0,12,observed_at=NOW-timedelta(minutes=6)),observation(1,10)]
        self.assertIsNone(resolve(profile("strict"),rows,as_of=NOW,target=TARGET)["value"])
        r=resolve(profile(),rows,as_of=NOW,target=TARGET)
        self.assertEqual(r["value"],10);self.assertEqual(r["reason"],"fallback:stale")
    def test_compare_no_value_incompatible_unit(self):
        rows=[observation(0,10),observation(1,12),observation(2,15,unit="license")]
        r=resolve(profile("compare"),rows,as_of=NOW,target=TARGET)
        self.assertIsNone(r["value"]);self.assertEqual(r["deltas"][0]["relative_percent"],20)
        self.assertEqual(r["series"][2]["reason"],"incompatible")
    def test_as_of_and_coverage(self):
        rows=[observation(0,12,received_at=NOW+timedelta(minutes=1)),observation(1,10,coverage=None)]
        r=resolve(profile(),rows,as_of=NOW,target=TARGET)
        self.assertIsNone(r["value"]);self.assertIsNone(r["series"][0]["observation"])
        self.assertEqual(r["series"][1]["reason"],"insufficient_coverage")
    def test_zero_coverage_never_eligible(self):
        rows=[observation(0,0,coverage=0),observation(1,2,coverage=.5)]
        r=resolve(profile(min_coverage=0),rows,as_of=NOW,target=TARGET)
        self.assertEqual(r["series"][0]["reason"],"insufficient_coverage")
        self.assertEqual(r["value"],2); self.assertEqual(r["deltas"],[])
    def test_unequal_coverage_separate_series_no_delta(self):
        rows=[observation(0,0,coverage=.5),observation(1,2,coverage=.75),observation(2,3,coverage=.5)]
        r=resolve(profile("compare",min_coverage=.5),rows,as_of=NOW,target=TARGET)
        self.assertTrue(all(x["reason"]=="eligible" for x in r["series"]))
        self.assertEqual([x["source"] for x in r["deltas"]],[ORDER[2]])
        self.assertIsNone(r["deltas"][0]["relative_percent"])
    def test_profile_revision_isolated(self):
        rows=[observation(0,12),observation(1,10)]
        old=resolve(profile(),rows,as_of=NOW,target=TARGET)
        new=resolve(profile(revision=2,order=list(reversed(ORDER))),rows,as_of=NOW,target=TARGET)
        self.assertEqual((old["value"],new["value"]),(12,10))
        self.assertEqual(old["profile_revision"],1)
    def test_historical_snapshot_reproduced_as_of_later(self):
        r=resolve(profile(),[observation(0,12)],as_of=NOW+timedelta(days=1),target=TARGET)
        self.assertEqual(r["value"],12)
    def test_ambiguous_history_rejected(self):
        with self.assertRaises(ContractError):
            resolve(profile(),[observation(0,12),observation(0,13)],as_of=NOW,target=TARGET)

from dashspec.metrics import interval_metrics, sample_percentiles, utilization
class MetricTests(unittest.TestCase):
    def test_common_formulas(self):
        result=interval_metrics([interval("a",0,60),interval("b",30,90)],NOW,NOW+timedelta(hours=2),complete_coverage=True)
        self.assertEqual(result["values"],{"runtime_seconds":7200,"union_seconds":5400,"peak_concurrency":2,"average_concurrency":1})
    def test_rank_method_and_null(self):
        self.assertEqual(sample_percentiles(range(1,101),complete_coverage=True)["values"],{"p50":50,"p90":90,"p95":95,"p99":99})
        self.assertIsNone(sample_percentiles([0,None],complete_coverage=True)["values"]["p50"])
    def test_capacity_integral(self):
        a=dict(interval("a",0,30),used=5,capacity=10)
        b=dict(interval("b",30,60),used=10,capacity=20)
        self.assertEqual(utilization([a,b])["value"],50)
        self.assertIsNone(utilization([dict(a,capacity=0),b])["value"])
        self.assertIsNone(utilization([dict(a,used=None),b])["value"])
        with self.assertRaises(ContractError):utilization([a,a])
