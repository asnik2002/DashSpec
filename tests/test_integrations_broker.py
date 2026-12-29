from dataclasses import replace
from datetime import datetime,timedelta
from pathlib import Path
import sys,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.core import ContractError
from dashspec.agent_read import ReadMapping,plan_agent_page
from dashspec.integrations import empty_dimension_state,apply_dimension_page
from dashspec.assistant_broker import answer_metric,report_draft,FIELDS
from dashspec.access import FixtureGrant,FixturePrincipal

class AgentReadTests(unittest.TestCase):
    def setUp(self):
        self.m=ReadMapping("fixture_schema","fixture_table",tuple(zip(
            ("user_name","computer_name","executable_name","sample_time","cpu_percent"),
            ("u","pc","exe","ts","cpu"))),"uid","ts","event_time",True)
        self.a=datetime(2026,12,26)
        self.b=self.a+timedelta(days=1)
    def plan(self,m=None,**kwargs):
        return plan_agent_page(m or self.m,start=self.a,end=self.b,limit=10,**kwargs)
    def test_parameterized_keyset(self):
        r=self.plan(after=(self.a,"fixture-id"))
        self.assertTrue(r["sql"].startswith("SELECT TOP (?)"))
        self.assertIn("ORDER BY [ts], [uid]",r["sql"])
        self.assertNotIn("fixture-id",r["sql"])
        self.assertEqual(r["parameters"],(10,self.a,self.b,self.a,self.a,"fixture-id"))
        self.assertTrue(r["requires_overlap_reconciliation"])
        self.assertEqual(r["execution"],"NOT RUN")
    def test_confirmed_watermark(self):
        self.assertFalse(self.plan(replace(self.m,ordering_time="updated",ordering_kind="modified_time"))["requires_overlap_reconciliation"])
    def test_unsafe_mapping(self):
        for m in (replace(self.m,table="x; DROP TABLE y"),replace(self.m,key_confirmed=False),
                  replace(self.m,data_mode="production"),replace(self.m,stable_id="TS"),
                  replace(self.m,columns=(("user_name",None),)+self.m.columns[1:])):
            with self.subTest(m=m),self.assertRaises(ContractError):self.plan(m)
    def test_outside_cursor(self):
        with self.assertRaises(ContractError):self.plan(after=(self.b,1))
    def test_limit(self):
        with self.assertRaises(ContractError):plan_agent_page(self.m,start=self.a,end=self.b,limit=0)

class DimensionTests(unittest.TestCase):
    def setUp(self):
        self.state=empty_dimension_state()
        self.row=dict(data_mode="fixture",id="fixture-person",rev=1,dept="fixture-team",secret="excluded")
        self.base=dict(connector="fixture-hr",kind="hr",scope="fixture-org",mapping_version="1",
            field_map={"external_id":"id","external_revision":"rev","department":"dept"},
            allowed_fields={"external_id","external_revision","department"},batch_id="batch1",
            cursor_before=None,cursor_after="page2",rows=[self.row],data_mode="fixture")
    def run_page(self,state=None,**kw):
        return apply_dimension_page(self.state if state is None else state,**(self.base|kw))
    def test_preview_and_replay(self):
        preview,r=self.run_page(preview=True)
        self.assertEqual(preview,self.state)
        self.assertEqual(r["new_revisions"],1)
        new,r=self.run_page()
        self.assertNotIn("secret",next(iter(new["records"].values())))
        self.assertEqual(self.run_page(new),(new,r))
    def test_scope_separation_and_duplicate(self):
        new,_=self.run_page()
        new2,r=self.run_page(new,batch_id="batch2",cursor_before="page2",cursor_after="page3")
        self.assertEqual(r["duplicates"],1)
        new3,r=self.run_page(new2,scope="other")
        self.assertEqual(len(new3["records"]),2)
    def test_failure_no_advance_and_retry(self):
        new,r=self.run_page(complete=False)
        self.assertEqual(new["cursors"],{})
        self.assertEqual(new["records"],{})
        self.assertEqual(r["status"],"failed")
        new2,r=self.run_page(new,batch_id="retry")
        self.assertEqual(r["new_revisions"],1)
    def test_conflicts_atomic(self):
        new,_=self.run_page()
        for kw in ({"rows":[self.row|{"dept":"changed"}]},
                   {"batch_id":"next","cursor_before":"page2","rows":[self.row|{"dept":"changed"}]},
                   {"batch_id":"next"}):
            with self.assertRaises(ContractError):self.run_page(new,**kw)
        self.assertEqual(len(new["records"]),1)
    def test_invalid_mapping(self):
        for kw in ({"data_mode":"production"},{"field_map":self.base["field_map"]|{"secret":"secret"}},
                   {"field_map":self.base["field_map"]|{"department":[]}}):
            with self.assertRaises(ContractError):self.run_page(**kw)

class BrokerTests(unittest.TestCase):
    def setUp(self):
        self.query=dict(intent="metric_observations",metric="observed_process_count",channel="POLL",organization="org",product="fixture-app",from_day="2026-12-25",to_day="2026-12-26")
        fields=frozenset((*FIELDS,"day","organization_id","product"))
        self.p=FixturePrincipal("fixture", (FixtureGrant("read","org","dept-a",fields),))
        row=dict(data_mode="fixture",organization_id="org",department_id="dept-a",product="fixture-app",
            metric="observed_process_count",source="SRC-POLL",channel="POLL",unit="process",
            value=0,day="2026-12-26",day_status="provisional",evidence_ref="fixture-1",definition_version="1",secret="excluded")
        self.rows=[row,row|{"value":None,"evidence_ref":"fixture-2"},row|{"department_id":"dept-b","value":999}]
    def answer(self,req=None,**kw):
        return answer_metric(self.p,self.rows,req or self.query,max_rows=kw.get("max_rows",10))
    def test_scope_unknown_zero_and_provenance(self):
        r=self.answer()
        self.assertEqual([x["value"] for x in r["observations"]],[0,None])
        self.assertNotIn("secret",r["observations"][0])
        self.assertEqual(r["model_status"],"NOT RUN")
        self.assertFalse(r["external_actions"])
    def test_query_injection_and_unauthorized(self):
        for req in (self.query|{"sql":"SELECT *"},self.query|{"organization":"other"},self.query|{"metric":"unapproved"},self.query|{"channel":"GUARD"},self.query|{"from_day":"bad"}):
            with self.assertRaises(ContractError):self.answer(req)
    def test_malformed_grant_fails_closed_before_broker_scope_check(self):
        bad=FixturePrincipal("fixture",("fixture-not-a-grant",))
        with self.assertRaises(ContractError):
            answer_metric(bad,self.rows,self.query,max_rows=10)
    def test_ineligible_org_grant_cannot_borrow_fields_from_foreign_org(self):
        grant=self.p.grants[0]
        p=FixturePrincipal("fixture",(
            replace(grant,fields=frozenset({"value"})),
            replace(grant,organization="foreign-org"),
        ))
        with self.assertRaises(ContractError):
            answer_metric(p,[],self.query,max_rows=10)

    def test_bounded(self):
        self.assertTrue(self.answer(max_rows=1)["truncated"])
        with self.assertRaises(ContractError):self.answer(max_rows=0)
    def test_draft_no_write(self):
        self.assertTrue(report_draft({"intent":"report_draft","template":"usage"},allowed_templates={"usage"})["requires_human_confirmation"])
        with self.assertRaises(ContractError):report_draft({"intent":"report_draft","template":"usage","execute":True},allowed_templates={"usage"})
