"""T16/T21 deterministic integration tests. No network, production, live source, or DB."""
from datetime import datetime, date, time, timedelta, timezone
from pathlib import Path
import json,sys,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.core import ContractError
from dashspec.source_adapters import normalize_poll,normalize_flexlm_counts,normalize_guardant_pages
from dashspec.batch import empty_fixture_state,apply_fixture_batch
from dashspec.catalog import Alias,resolve_alias
from dashspec.intervals import observed_poll_points
from dashspec.quality import day_revision,resolve_scoped_revisions,_REVISION_FIELDS
from dashspec.access import FixtureGrant,FixturePrincipal
from dashspec.reports import snapshot_report,deliver_json
from dashspec.diagnostics import source_health

ROOT=Path(__file__).resolve().parents[1]
NOW=datetime(2026,12,26,12,tzinfo=timezone.utc)
STAMP=datetime(2026,12,25,8,tzinfo=timezone.utc)
ORDER=[("SRC-GUARD","GUARD"),("SRC-SESS","SESS-COUNT"),("SRC-POLL","POLL"),("SRC-SESS","SESS-FLEX")]
TARGET=dict(product="fixture-CAD-A",metric="active_session_observed",scope="fixture-pool",
            unit="session",semantics="fixture-session-snapshot",definition_version="fixture-v1",
            period="2026-12-25T08:00:00Z/2026-12-25T08:05:00Z",freshness_at=STAMP)
PROFILE=dict(product=TARGET["product"],metric=TARGET["metric"],scope=TARGET["scope"],
             mode="preferred-fallback",order=ORDER,revision=1,max_lag_seconds=300,min_coverage=1)
ORG="fixture-org"; DEPT="fixture-dept"
P=FixturePrincipal("fixture-analyst",(FixtureGrant("compare",ORG,DEPT,frozenset(_REVISION_FIELDS)),))

def c05_rows():
    data=json.loads((ROOT/"web/fixture.json").read_text())
    assert data["data_mode"]=="fixture"
    rows=[]
    for r in data["metrics"]:
        if r["dimensions"]["product_id"]!=TARGET["product"] or r["period"]["from"]!=TARGET["period"].split("/")[0]:continue
        # Explicit synthetic projection: computed_at is availability only in this fixture,
        # not inferred real source receive time. Same-scope session mapping is fixture-only.
        rows.append(dict(TARGET,metric=r["metric_id"],unit=r["unit"],
            semantics="fixture-session-snapshot" if r["comparison_compatible"] else "fixture-other-snapshot",
            source_id=r["source"]["source_id"],channel_id=r["source"]["channel_id"],
            value=r["value"],data_mode="fixture",organization_id=ORG,department_id=DEPT,
            coverage=r["coverage"],quality=r["quality"],revision=r["source"]["revision"],
            mapping_version=r["source"]["mapping_version"],day_status=r["day_status"],
            evidence_ref=r["source"]["source_record_refs"][0],observed_at=STAMP,
            received_at=datetime.fromisoformat(r["computed_at"])))
    return rows

class ReconcileMVP(unittest.TestCase):
    def setUp(self):
        self.rows=c05_rows()
        self.guard=next(r for r in self.rows if r["channel_id"]=="GUARD")
        self.count=next(r for r in self.rows if r["channel_id"]=="SESS-COUNT")
    def reconcile(self,rows=None,profile=PROFILE,as_of=NOW,principal=P):
        return resolve_scoped_revisions(principal,profile,self.rows if rows is None else rows,
            as_of=as_of,target=TARGET,organization=ORG,department=DEPT)
    def test_three_sources_and_two_third_source_channels(self):
        self.assertEqual(len(set(r["source_id"] for r in self.rows)),3)
        self.assertEqual(len(self.rows),4)
        result=self.reconcile()
        self.assertEqual(result["value"],self.guard["value"])
        self.assertEqual([x["reason"] for x in result["series"]],["eligible","eligible","incompatible","incompatible"])
        self.assertEqual(result["deltas"][0]["delta"],self.count["value"]-self.guard["value"])
        self.assertEqual(len(result["deltas"]),1)
    def test_strict_fallback_and_compare_never_sum(self):
        rows=[r|{"value":None} if r["channel_id"]=="GUARD" else r for r in self.rows]
        self.assertIsNone(self.reconcile(rows,PROFILE|{"mode":"strict"})["value"])
        self.assertEqual(self.reconcile(rows)["value"],self.count["value"])
        self.assertIsNone(self.reconcile(rows,PROFILE|{"mode":"compare"})["value"])
        self.assertEqual(self.reconcile(rows)["reason"],"fallback:unknown")
    def test_zero_and_priority_version(self):
        rows=[r|{"value":0} if r["channel_id"]=="GUARD" else r for r in self.rows]
        self.assertEqual(self.reconcile(rows)["value"],0)
        self.assertIsNone(self.reconcile(rows)["deltas"][0]["relative_percent"])
        profile=PROFILE|{"order":[ORDER[1],ORDER[0],*ORDER[2:]],"revision":2}
        self.assertEqual(self.reconcile(rows,profile)["value"],self.count["value"])
        self.assertEqual(self.reconcile(rows,profile)["profile_revision"],2)
    def test_late_revision_as_of_no_future_evidence(self):
        late=self.guard|{"revision":2,"value":99,"received_at":NOW+timedelta(minutes=1),
                         "evidence_ref":"fixture-late","day_status":"corrected"}
        rows=self.rows+[late]
        self.assertEqual(self.reconcile(rows)["value"],self.guard["value"])
        self.assertEqual(self.reconcile(rows,as_of=NOW+timedelta(minutes=2))["value"],99)
        self.assertEqual(self.reconcile(rows,as_of=NOW+timedelta(minutes=2))["selected"]["observation"]["day_status"],"corrected")
    def test_acl_before_revision_selection(self):
        foreign=self.guard|{"revision":999,"value":999,"department_id":"fixture-other","evidence_ref":"hidden"}
        self.assertEqual(self.reconcile(self.rows+[foreign])["value"],self.guard["value"])
        no_access=FixturePrincipal("fixture-other",(FixtureGrant("compare",ORG,"fixture-other",frozenset(_REVISION_FIELDS)),))
        with self.assertRaises(ContractError):self.reconcile(principal=no_access)
        denied=FixturePrincipal("fixture-no-fields",(FixtureGrant("compare",ORG,DEPT,frozenset({"value"})),))
        with self.assertRaises(ContractError):self.reconcile(principal=denied)
    def test_conflicting_and_nonmonotonic_revision_rejected(self):
        with self.assertRaises(ContractError):self.reconcile(self.rows+[self.guard|{"value":99}])
        with self.assertRaises(ContractError):self.reconcile(self.rows+[self.guard|{"revision":2,"value":99}])
        self.assertEqual(self.reconcile(self.rows+[self.guard])["value"],self.guard["value"])

class ImportMVP(unittest.TestCase):
    def test_agent_retry_mapping_late_revision_and_export(self):
        def poll(cpu):
            return normalize_poll(dict(user_name="fixture-user",computer_name="fixture-device",
                executable_name="fixture.exe",sample_time="2026-12-25T08:00:00",cpu_percent=cpu),
                timezone_name="UTC",received_at=NOW,source_record_id="fixture-id",fixture=True)
        def ingest(state,i,rows,before,after,complete=True):
            return apply_fixture_batch(state,batch_id=f"00000000-0000-4000-8000-{i:012}",
                source="SRC-POLL",channel="POLL",cursor_before=before,cursor_after=after,rows=rows,complete=complete)
        r=poll(0);state=empty_fixture_state()
        failed,_=ingest(state,1,[r],None,"cursor",False)
        self.assertFalse(failed["cursors"])
        a,e=ingest(failed,2,[r],None,"cursor")
        replay,_=ingest(a,2,[r],None,"cursor");self.assertEqual(a,replay)
        alias=Alias(ORG,"SRC-POLL","POLL","executable","fixture.exe","fixture-CAD-A",None,1,STAMP,None,STAMP)
        mapped=resolve_alias([alias],organization=ORG,source="SRC-POLL",channel="POLL",entity_kind="executable",
                             external_id=r["normalized"]["executable_name"],event_at=STAMP,as_of=NOW)
        self.assertEqual(mapped["canonical_id"],"fixture-CAD-A")
        self.assertEqual(observed_poll_points([r])[0]["cpu_percent"],"0.0000")
        self.assertIsNone(observed_poll_points([r])[0]["duration_seconds"])
        late=poll(42);b,e2=ingest(a,3,[late],"cursor","cursor2")
        self.assertEqual(len(next(iter(b["revisions"].values()))),2)
        args=dict(source="SRC-POLL",channel="POLL",day=date(2026,12,25),timezone_name="UTC",close_after=time(9),
                  coverage=1,verified=True,has_problem=False)
        d1=day_revision([],**args,as_of=NOW,evidence_ref=r["content_hash"])
        d2=day_revision(d1,**args,as_of=NOW+timedelta(minutes=1),evidence_ref=late["content_hash"])
        self.assertEqual(d2[-1]["state"],"corrected")
        row=dict(data_mode="fixture",organization_id=ORG,department_id=DEPT,product=mapped["canonical_id"],
                 value=42,day_status=d2[-1]["state"],evidence_ref=late["content_hash"])
        p=FixturePrincipal("fixture-exporter",(FixtureGrant("export",ORG,DEPT,frozenset(row)),))
        encoded,digest=snapshot_report(p,[row],fields=("product","value","evidence_ref"),filters={"product":"fixture-CAD-A"},
                                        data_version="2",metric_versions={"cpu":"fixture-v1"},report_id="fixture-report")
        delivered=json.loads(deliver_json(p,encoded,digest))
        self.assertEqual(delivered["rows"][0]["day_status"],"corrected")
        self.assertNotIn("department_id",delivered["rows"][0])
        with self.assertRaises(ContractError):deliver_json(FixturePrincipal("revoked",()),encoded,digest)
    def test_source_health_not_zero(self):
        h=source_health(source="SRC-SESS",channel="SESS-FLEX",now=NOW,last_success=None,last_event=None,
                        backlog=None,error_category="permission",max_lag_seconds=300)
        self.assertEqual(h["status"],"unavailable");self.assertIsNone(h["lag_seconds"])
    def test_guard_and_flex_zero_are_different_metrics(self):
        g=normalize_guardant_pages([({"sessions":[]},0)],observed_at=STAMP,fixture=True)
        f=normalize_flexlm_counts("Users of fixture-feature: (Total of 7 licenses issued; Total of 0 licenses in use)",
            exit_code=0,observed_at=STAMP,feature="fixture-feature",pool_ref="fixture-pool",fixture=True)
        self.assertEqual(g,[]);self.assertEqual(f["used_count"],0)
        self.assertEqual((f["source_id"],f["channel_id"],f["unit"]),("SRC-SESS","SESS-FLEX","license"))

class RecoveryMVP(unittest.TestCase):
    def test_crash_after_batch_commit_before_job_checkpoint(self):
        from dashspec.jobs import RetryPolicy,enqueue,claim,checkpoint,finish
        def at(seconds):return NOW+timedelta(seconds=seconds)
        q,_=enqueue((),job_id="fixture-recovery",kind="import",source="SRC-POLL",channel="POLL",
                    key="fixture-recovery",now=NOW,policy=RetryPolicy(3,5,20))
        q,first=claim(q,worker="fixture-worker-a",now=NOW,lease_seconds=10,scope_limit=1)
        row=normalize_poll(dict(user_name="fixture-user",computer_name="fixture-host",
            executable_name="fixture.exe",sample_time="2026-12-26T12:00:00",cpu_percent=0),
            timezone_name="UTC",received_at=NOW,fixture=True,source_record_id="fixture-row")
        args=dict(batch_id="00000000-0000-4000-8000-000000000999",source="SRC-POLL",channel="POLL",
                  cursor_before=None,cursor_after="fixture-page1",rows=[row])
        state,committed=apply_fixture_batch(empty_fixture_state(),**args)
        # Simulate process loss before job checkpoint, only the batch transaction survived.
        self.assertIsNone(first.cursor)
        q,retry=claim(q,worker="fixture-worker-b",now=at(10),lease_seconds=10,scope_limit=1)
        self.assertIsNone(retry)
        q,retry=claim(q,worker="fixture-worker-b",now=at(15),lease_seconds=10,scope_limit=1)
        self.assertEqual(retry.attempt,2)
        replay,result=apply_fixture_batch(state,**args)
        self.assertEqual(replay,state);self.assertEqual(result,committed)
        self.assertEqual(len(replay["revisions"]),1)
        with self.assertRaises(ContractError):
            checkpoint(retry,worker="fixture-worker-a",fence=first.fence,now=at(16),
                       cursor="fixture-page1",progress=1,effect_key=args["batch_id"])
        retry=checkpoint(retry,worker="fixture-worker-b",fence=retry.fence,now=at(16),
                         cursor="fixture-page1",progress=1,effect_key=args["batch_id"])
        done=finish(retry,worker="fixture-worker-b",fence=retry.fence,now=at(17))
        self.assertEqual(done.cursor,replay["cursors"][("SRC-POLL","POLL")])
        self.assertEqual(done.status,"completed")
        health=source_health(source="SRC-POLL",channel="POLL",now=at(17),last_success=at(17),
                             last_event=NOW,backlog=0,error_category=None,max_lag_seconds=300)
        self.assertEqual(health["status"],"healthy")
        # This fixture does not prove transactional fencing, SQL RPO/RTO, or actual restore.
