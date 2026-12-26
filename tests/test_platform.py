from datetime import datetime,timedelta,timezone
from dataclasses import replace
from pathlib import Path
import json,sys,unittest
import jsonschema
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.core import ContractError
from dashspec.access import FixtureGrant,FixturePrincipal,authorized_rows,authorize_change
from dashspec.catalog import Alias,resolve_alias,preview_aliases
from dashspec.jobs import RetryPolicy,enqueue,claim,checkpoint,fail,cancel,finish,status_snapshot
from dashspec.diagnostics import source_health
NOW=datetime(2026,12,26,12,tzinfo=timezone.utc)
SCHEMA=json.loads((Path(__file__).resolve().parents[1]/"contracts/contracts.schema.json").read_text())
def verify_contract(name,row):
    jsonschema.Draft202012Validator({"$defs":SCHEMA["$defs"],"$ref":"#/$defs/"+name},
                                   format_checker=jsonschema.Draft202012Validator.FORMAT_CHECKER).validate(row)
def seconds(n):return NOW+timedelta(seconds=n)

class AccessTests(unittest.TestCase):
    def setUp(self):
        self.rows=[dict(data_mode="fixture",organization_id="org",department_id=d,value=i,private="fixture-sensitive") for i,d in enumerate(("a","b"))]
        self.p=FixturePrincipal("fixture-user",(FixtureGrant("read","org","a",frozenset(("value","department_id"))),))
    def test_row_and_field_scope(self):
        self.assertEqual(authorized_rows(self.p,self.rows,action="read",fields=["value"]),[{"value":0}])
        self.assertEqual(authorized_rows(self.p,self.rows,action="read",fields=["value"],filters={"department_id":"b"}),[])
    def test_private_filter_denied(self):
        with self.assertRaises(ContractError):authorized_rows(self.p,self.rows,action="read",fields=["value"],filters={"private":"fixture-sensitive"})
    def test_export_requires_explicit_grant(self):
        with self.assertRaises(ContractError):authorized_rows(self.p,self.rows,action="export",fields=["value"])
    def test_priority_scope(self):
        p=FixturePrincipal("fixture-admin",(FixtureGrant("edit_priority","org","a",frozenset()),))
        self.assertTrue(authorize_change(p,action="edit_priority",organization="org",department="a"))
        with self.assertRaises(ContractError):authorize_change(p,action="edit_priority",organization="org",department="b")
    def test_no_grant_union_across_fields(self):
        p=FixturePrincipal("fixture-user",(FixtureGrant("read","org","a",frozenset(("value",))),
                                          FixtureGrant("read","org","b",frozenset(("private",)))))
        with self.assertRaises(ContractError): authorized_rows(p,self.rows,action="read",fields=["value","private"])

def alias(**kw):
    d=dict(organization="org",source="SRC-POLL",channel="POLL",entity_kind="executable",external_id="demo.exe",
           canonical_id="fixture-product",version_id="v1",revision=1,valid_from=seconds(-100),valid_to=None,recorded_at=seconds(-100))
    d.update(kw);return Alias(**d)
def lookup(a,**kw):
    d=dict(organization="org",source="SRC-POLL",channel="POLL",entity_kind="executable",external_id="demo.exe",event_at=NOW,as_of=NOW)
    d.update(kw);return resolve_alias(a,**d)
class CatalogTests(unittest.TestCase):
    def test_isolation_and_unknown(self):
        self.assertEqual(lookup([alias()])["canonical_id"],"fixture-product")
        self.assertEqual(lookup([alias()],organization="other")["status"],"unknown")
        self.assertEqual(lookup([alias()],external_id="Demo.exe")["status"],"unknown")
    def test_effective_boundary(self):
        a=alias(valid_to=NOW);b=alias(valid_from=NOW,version_id="v2")
        self.assertEqual(lookup([a,b])["version_id"],"v2")
    def test_as_of_revisions(self):
        a=alias();b=replace(a,canonical_id="other-product",revision=2,recorded_at=seconds(10))
        self.assertEqual(lookup([a,b])["canonical_id"],a.canonical_id)
        self.assertEqual(lookup([a,b],as_of=seconds(20))["canonical_id"],b.canonical_id)
    def test_ambiguous_overlap_retained(self):
        a=alias();b=alias(valid_from=seconds(-10),canonical_id="other-product")
        x=lookup([a,b]);self.assertEqual(x["status"],"ambiguous");self.assertIsNone(x["canonical_id"]);self.assertEqual(len(x["candidates"]),2)
    def test_preview_append_and_stale(self):
        a=alias();b=replace(a,revision=2,recorded_at=seconds(10))
        old=(a,);new=preview_aliases(old,[b]);self.assertEqual(len(old),1);self.assertEqual(len(new),2)
        with self.assertRaises(ContractError):preview_aliases(new,[replace(a,canonical_id="conflict")])
    def test_invalid_scope(self):
        with self.assertRaises(ContractError):lookup([alias(channel="GUARD")])

POLICY=RetryPolicy(2,5,20)
def make(queue=(),**kw):
    d=dict(job_id="fixture-job",kind="import",source="SRC-POLL",channel="POLL",key="fixture-key",now=NOW,policy=POLICY)
    d.update(kw);return enqueue(queue,**d)
def acquire(queue,now=NOW,worker="worker-a",limit=1):
    return claim(queue,worker=worker,now=now,lease_seconds=10,scope_limit=limit)
class JobsTests(unittest.TestCase):
    def test_idempotency_and_scope(self):
        q,j=make();again,j2=make(q,job_id="fixture-other")
        self.assertEqual(q,again);self.assertEqual(j,j2)
        q,j2=make(q,job_id="fixture-other",source="SRC-GUARD",channel="GUARD");self.assertEqual(len(q),2)
    def test_replay_never_hides_later_id_collision_or_duplicate(self):
        q,a=make();q,b=make(q,job_id="other",key="other-key")
        for order in (q,tuple(reversed(q))):
            with self.assertRaises(ContractError):make(order,job_id="other")
            self.assertEqual(make(order)[1],a)
        with self.assertRaises(ContractError):make((a,a))
        with self.assertRaises(ContractError):make((a,replace(b,data_mode="observed")))
    def test_limit_and_channel_independence(self):
        q,j=make();q,_=make(q,job_id="fixture-job2",key="fixture-key2")
        q,_=make(q,job_id="fixture-job3",key="fixture-key3",source="SRC-GUARD",channel="GUARD")
        q,a=acquire(q);q,b=acquire(q,worker="worker-b")
        self.assertNotEqual(a.scope,b.scope)
        self.assertIsNone(acquire(q,worker="worker-c")[1])
    def test_recovery_cursor_and_fence(self):
        q,j=make();q,j=acquire(q)
        j=checkpoint(j,worker="worker-a",fence=j.fence,now=seconds(1),cursor="fixture-page1",progress=.5,effect_key="fixture-effect1")
        q,b=acquire((j,),seconds(10),worker="worker-b");self.assertIsNone(b)
        q,b=acquire(q,seconds(15),worker="worker-b");self.assertEqual(b.cursor,"fixture-page1");self.assertEqual(b.attempt,2)
        with self.assertRaises(ContractError): checkpoint(b,worker="worker-a",fence=j.fence,now=seconds(16),cursor="fixture-page2",progress=1,effect_key="fixture-effect2")
        b=checkpoint(b,worker="worker-b",fence=b.fence,now=seconds(16),cursor="fixture-page2",progress=1,effect_key="fixture-effect2")
        b=finish(b,worker="worker-b",fence=b.fence,now=seconds(17))
        self.assertEqual(b.status,"completed");verify_contract("C-06",status_snapshot(b))
    def test_retry_dead_letter(self):
        q,j=make();q,j=acquire(q)
        j=fail(j,worker="worker-a",fence=j.fence,now=seconds(1),error_code="timeout")
        self.assertEqual(j.available,seconds(6))
        q,j=acquire((j,),seconds(6));j=fail(j,worker="worker-a",fence=j.fence,now=seconds(7),error_code="timeout")
        self.assertEqual(j.status,"failed")
    def test_cancel_running(self):
        q,j=make();q,j=acquire(q);j=cancel(j,seconds(1))
        with self.assertRaises(ContractError):checkpoint(j,worker="worker-a",fence=j.fence,now=seconds(2),cursor="fixture-page",progress=1,effect_key="fixture-effect")
        self.assertEqual(finish(j,worker="worker-a",fence=j.fence,now=seconds(2)).status,"cancelled")
    def test_replay_conflict_and_no_progress_regression(self):
        q,j=make();q,j=acquire(q)
        args=dict(worker="worker-a",fence=j.fence,now=seconds(1),cursor="fixture-page",progress=.5,effect_key="fixture-effect")
        j=checkpoint(j,**args);self.assertEqual(j,checkpoint(j,**args))
        with self.assertRaises(ContractError):checkpoint(j,**dict(args,cursor="fixture-wrong"))
        with self.assertRaises(ContractError):checkpoint(j,**dict(args,progress=.25))
    def test_expired_lease_cannot_commit(self):
        q,j=make();q,j=acquire(q)
        with self.assertRaises(ContractError):checkpoint(j,worker="worker-a",fence=j.fence,now=seconds(10),cursor="x",progress=1,effect_key="x")

def health(**kw):
    d=dict(source="SRC-POLL",channel="POLL",now=NOW,last_success=seconds(-10),last_event=seconds(-20),
           backlog=0,error_category=None,max_lag_seconds=300)
    d.update(kw);return source_health(**d)
class HealthTests(unittest.TestCase):
    def test_source_state_contract(self):
        x=health();self.assertEqual(x["status"],"healthy");verify_contract("C-11",x)
    def test_unknown_is_not_zero(self):
        x=health(last_event=None,last_success=None,backlog=None);self.assertEqual(x["status"],"unknown");self.assertIsNone(x["lag_seconds"])
    def test_failure_and_recovery_are_separate_by_channel(self):
        a=health(error_category="unavailable");b=health(source="SRC-SESS",channel="SESS-FLEX")
        self.assertEqual(a["status"],"unavailable");self.assertEqual(b["status"],"healthy")
    def test_stale_success(self):
        self.assertEqual(health(last_success=seconds(-301))["status"],"degraded")
    def test_error_payload_not_exported(self):
        with self.assertRaises(ContractError):health(error_category="random raw error text")

from dashspec.jobs import renew,schedule_slots
class ScheduleTests(unittest.TestCase):
    def test_bounded_catchup_watermark(self):
        slots=schedule_slots(anchor=NOW,after=seconds(-1),through=seconds(25),interval_seconds=5,limit=3)
        self.assertEqual(slots,(NOW,seconds(5),seconds(10)))
        self.assertEqual(schedule_slots(anchor=NOW,after=slots[-1],through=seconds(25),interval_seconds=5,limit=9),
                         (seconds(15),seconds(20),seconds(25)))
    def test_renewal_and_expiry(self):
        q,j=make();q,j=acquire(q)
        j=renew(j,worker="worker-a",fence=j.fence,now=seconds(5),lease_seconds=10)
        self.assertEqual(j.lease_until,seconds(15))
        with self.assertRaises(ContractError):renew(j,worker="worker-a",fence=j.fence,now=seconds(15),lease_seconds=10)
