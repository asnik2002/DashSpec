from dataclasses import replace
from datetime import datetime,timezone,timedelta
from pathlib import Path
import sys,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.core import ContractError
from dashspec.inventory import InventoryEvent,inventory_as_of,usage_classification,lifecycle_status
from dashspec.entitlements import PoolRevision,pool_snapshot,totals_by_unit,renewals
from dashspec.projects import ProjectLink,attribute
from dashspec.metrics import license_window
NOW=datetime(2026,12,26,12,tzinfo=timezone.utc)
def t(m):return NOW+timedelta(minutes=m)
def event(**kw):
    base=dict(event_id="fixture-1",organization="fixture-org",device="fixture-device",product="fixture-cad",version="v1",source="SRC-POLL",channel="POLL",kind="install",event_at=t(-120),recorded_at=t(-110),revision=1)
    base.update(kw);return InventoryEvent(**base)
def inventory(rows,**kw):
    args=dict(organization="fixture-org",source="SRC-POLL",channel="POLL",event_at=NOW,as_of=NOW);args.update(kw)
    return inventory_as_of(rows,**args)
class InventoryTests(unittest.TestCase):
    def test_explicit_history(self):
        a=event();b=event(event_id="fixture-2",kind="remove",event_at=t(-30),recorded_at=t(-20))
        self.assertEqual(inventory([a,b],event_at=t(-40))[0]["state"],"installed")
        self.assertEqual(inventory([a,b])[0]["state"],"removed")
        self.assertEqual(inventory([a,b])[0]["last_seen"],a.event_at)
    def test_seen_does_not_mean_install(self):
        self.assertEqual(inventory([event(kind="seen")])[0]["state"],"unknown")
        self.assertEqual(inventory([]),[])
    def test_corrected_revision_as_of(self):
        a=event();b=replace(a,kind="remove",revision=2,recorded_at=t(-10))
        self.assertEqual(inventory([a,b],event_at=t(-40),as_of=t(-20))[0]["state"],"installed")
        self.assertEqual(inventory([a,b])[0]["state"],"removed")
    def test_same_time_conflict(self):
        a=event();b=replace(a,event_id="fixture-2",kind="remove")
        self.assertEqual(inventory([a,b])[0]["state"],"conflict")
    def test_scope_and_fixture_only(self):
        self.assertEqual(inventory([event(organization="other")]),[])
        with self.assertRaises(ContractError):inventory([event(data_mode="observed")])
    def test_usage_coverage_and_today(self):
        self.assertEqual(usage_classification(installed="installed",observed_use=False,coverage_complete=True,period_closed=True),"unused")
        for complete,closed in [(False,True),(True,False)]:
            self.assertEqual(usage_classification(installed="installed",observed_use=False,coverage_complete=complete,period_closed=closed),"unknown")
        self.assertEqual(usage_classification(installed="unknown",observed_use=True,coverage_complete=False,period_closed=False),"used")
    def test_lifecycle_unknown(self):
        self.assertEqual(lifecycle_status(at=NOW,eol=None,eos=t(1),allowed=None),{"authorization":"unknown","eol":"unknown","eos":"future"})

def pool(**kw):
    x=dict(organization="fixture-org",vendor="fixture-vendor",pool="fixture-pool",contract="fixture-contract",model="floating",unit="concurrent_seat",
           products=("fixture-cad","fixture-cae"),capacity=40,reserved=5,valid_from=t(-120),valid_to=t(120),recorded_at=t(-180),revision=1)
    x.update(kw);return PoolRevision(**x)
def snap(rows,**kw):
    args=dict(organization="fixture-org",at=NOW,as_of=NOW);args.update(kw);return pool_snapshot(rows,**args)
class EntitlementTests(unittest.TestCase):
    def test_shared_pool_counted_once(self):
        a=pool();x=snap([a,a],products=("fixture-cad","fixture-cae"))
        self.assertEqual(totals_by_unit(x)["by_unit"],{"concurrent_seat":40})
        self.assertEqual(x[0]["available_unreserved"],35)
    def test_units_separate(self):
        x=snap([pool(),pool(pool="fixture-token",model="token",unit="token",capacity=100,reserved=0)])
        self.assertEqual(totals_by_unit(x)["by_unit"],{"concurrent_seat":40,"token":100})
    def test_asof_and_expiry(self):
        a=pool();b=replace(a,capacity=50,revision=2,recorded_at=t(-10))
        self.assertEqual(snap([a,b],at=t(-30),as_of=t(-20))[0]["capacity"],40)
        self.assertEqual(snap([a,b])[0]["capacity"],50)
        self.assertEqual(snap([a,b],at=t(120),as_of=t(120)),[])
        self.assertEqual(len(renewals(snap([a]),from_at=NOW,to_at=t(121))),1)
    def test_overlap_ambiguous(self):
        x=snap([pool(),pool(valid_from=t(-60),contract="alternate")])
        self.assertEqual(x[0]["status"],"ambiguous");self.assertTrue(totals_by_unit(x)["ambiguous_pool"])
    def test_unknown_and_zero(self):
        self.assertIsNone(totals_by_unit(snap([pool(capacity=None)]))["by_unit"]["concurrent_seat"])
        self.assertEqual(totals_by_unit(snap([pool(capacity=0,reserved=0)]))["by_unit"]["concurrent_seat"],0)
    def test_invalid_reserve_and_unit(self):
        for row in [pool(reserved=41),pool(unit="token"),pool(data_mode="observed")]:
            with self.assertRaises(ContractError):snap([row])
    def test_duplicate_totals_rejected(self):
        x=snap([pool()])
        with self.assertRaises(ContractError):totals_by_unit(x+x)

def link(**kw):
    d=dict(organization="fixture-org",entity_kind="session",entity_id="fixture-session",project="fixture-A",discipline="CAD",stage="design",valid_from=t(-60),valid_to=t(-30),recorded_at=t(-90),revision=1)
    d.update(kw);return ProjectLink(**d)
def attr(rows,**kw):
    d=dict(organization="fixture-org",entity_kind="session",entity_id="fixture-session",start=t(-60),end=NOW,as_of=NOW);d.update(kw)
    return attribute(rows,**d)
class ProjectTests(unittest.TestCase):
    def test_preserve_unknown_gap(self):
        x=attr([link()]);self.assertEqual([r["status"] for r in x],["attributed","unknown"])
        self.assertEqual(sum(r["seconds"] for r in x),3600)
    def test_change_boundary(self):
        x=attr([link(),link(project="fixture-B",valid_from=t(-30),valid_to=NOW)])
        self.assertEqual([r["project"] for r in x],["fixture-A","fixture-B"])
    def test_overlap_conflict(self):
        x=attr([link(),link(project="fixture-B",valid_from=t(-45),valid_to=NOW)])
        self.assertEqual([r["status"] for r in x],["attributed","ambiguous","attributed"])
    def test_asof_correction(self):
        a=link();b=replace(a,project="fixture-B",revision=2,recorded_at=t(-5))
        self.assertEqual(attr([a,b],end=t(-10),as_of=t(-10))[0]["project"],"fixture-A")
        self.assertEqual(attr([a,b])[0]["project"],"fixture-B")
    def test_no_unrelated_inference(self):
        self.assertEqual(attr([link(entity_kind="user")])[0]["status"],"unknown")
        with self.assertRaises(ContractError):attr([link(data_mode="observed")])

def seat(a,b,used,capacity,**kw):
    d=dict(data_mode="fixture",pool_key="fixture-pool",source="SRC-SESS",channel="SESS-FLEX",unit="concurrent_seat",start=t(a),end=t(b),used=used,capacity=capacity,evidence_ref=f"fixture-{a}-{b}");d.update(kw);return d
def window(rows,**kw):
    d=dict(start=t(-60),end=NOW,pool_key="fixture-pool",source="SRC-SESS",channel="SESS-FLEX",unit="concurrent_seat");d.update(kw);return license_window(rows,**d)
class LicenseMetricsTests(unittest.TestCase):
    def test_integral_and_saturation(self):
        x=window([seat(-60,-30,10,10),seat(-30,0,10,20)])
        self.assertAlmostEqual(x["utilization_percent"],200/3)
        self.assertEqual(x["saturated_seconds"],1800)
    def test_zero_used_valid(self):
        self.assertEqual(window([seat(-60,0,0,10)])["utilization_percent"],0)
    def test_gap_zero_capacity_unknown(self):
        for rows in ([seat(-60,-30,0,10)],[seat(-60,0,0,0)],[seat(-60,0,None,10)],[]):
            self.assertIsNone(window(rows)["utilization_percent"]);self.assertIsNone(window(rows)["saturated_seconds"])
    def test_cross_channel_or_pool_and_overlap_rejected(self):
        for rows in ([seat(-60,0,1,10,channel="SESS-COUNT")],[seat(-60,0,1,10,pool_key="other")],[seat(-60,-10,1,10),seat(-20,0,1,10)]):
            with self.assertRaises(ContractError):window(rows)
    def test_count_only_not_a_license(self):
        with self.assertRaises(ContractError):window([],channel="SESS-COUNT")

from dashspec.engineering import engineering_intervals
from dashspec.metrics import denial_counts
def eng(**kw):
    d=dict(data_mode="fixture",kind="confirmed_interval",organization="fixture-org",source="SRC-POLL",channel="POLL",product="fixture-CAD",version="v1",module=None,interval_id="fixture-interval",evidence_ref="fixture-evidence",start=t(-90),end=t(-30))
    d.update(kw);return d
def report(rows,**kw):
    d=dict(organization="fixture-org",source="SRC-POLL",channel="POLL",start=t(-60),end=NOW,complete_coverage=True);d.update(kw)
    return engineering_intervals(rows,**d)
class EngineeringTests(unittest.TestCase):
    def test_clip_version_and_module(self):
        a=eng();b=eng(interval_id="fixture-2",version="v2",module="fixture-module")
        x=report([a,b,a]);self.assertEqual(len(x),2);self.assertIsNone(x[0]["module"])
        self.assertEqual(x[0]["metrics"]["values"]["runtime_seconds"],1800)
        self.assertEqual(x[0]["gantt"][0]["start"],t(-60))
    def test_missing_version_and_noninterval_rejected(self):
        for r in [eng(version=None),eng(kind="point")]:
            with self.assertRaises(ContractError):report([r])
    def test_partial_coverage_keeps_lower_bound(self):
        x=report([eng()],complete_coverage=False)[0]
        self.assertEqual(x["metrics"]["quality"],"lower_bound")
        self.assertIsNone(x["metrics"]["values"]["average_concurrency"])
    def test_ambiguous_interval_rejected(self):
        with self.assertRaises(ContractError):report([eng(),eng(version="other")])
class DenialTests(unittest.TestCase):
    def test_dedup_and_unknown_coverage(self):
        x=dict(data_mode="fixture",source="SRC-SESS",channel="SESS-FLEX",pool_key="fixture-pool",event_type="denial",event_id="fixture-denial",event_at=t(-10),reason=None)
        args=dict(pool_key="fixture-pool",source="SRC-SESS",channel="SESS-FLEX",start=t(-60),end=NOW)
        r=denial_counts([x,x],coverage_complete=False,**args)
        self.assertEqual(r["observed_count"],1);self.assertIsNone(r["confirmed_total"])
        self.assertEqual(denial_counts([],coverage_complete=True,**args)["confirmed_total"],0)
        with self.assertRaises(ContractError):denial_counts([x,dict(x,reason="conflict")],coverage_complete=True,**args)
