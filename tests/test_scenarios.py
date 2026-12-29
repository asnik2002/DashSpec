from datetime import datetime,timezone,timedelta,date
from pathlib import Path
import unittest,json,sys
import jsonschema
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.core import ContractError
from dashspec.finance import convert_minor,allocate_cost,cost_per_hour_minor
from dashspec.optimization import seat_scenario
from dashspec.forecast import forecast_baseline
from dashspec.notifications import evaluate,acknowledge
from dashspec.reports import snapshot_report,deliver_json
from dashspec.access import FixturePrincipal,FixtureGrant
NOW=datetime(2026,12,26,12,tzinfo=timezone.utc)
def allocate(**kw):
    a=dict(total_minor=1000,currency="fixture-RUB",weights={"A":6,"B":3},unknown_weight=1,rule_version="fixture-v1",coverage_closed=True,evidence_refs=["fixture-evidence"])
    a.update(kw);return allocate_cost(**a)
class CostTests(unittest.TestCase):
    def test_conservation(self):
        x=allocate();self.assertEqual(x["allocated"],{"A":600,"B":300});self.assertEqual(x["unallocated_minor"],100)
    def test_rounding_conservation(self):
        x=allocate(total_minor=2,weights={"A":1,"B":1},unknown_weight=1)
        self.assertEqual(sum(x["allocated"].values())+x["unallocated_minor"],2)
    def test_unknown_allocation(self):
        self.assertEqual(allocate(coverage_closed=False)["unallocated_minor"],1000)
        self.assertEqual(allocate(weights={},unknown_weight=0)["unallocated_minor"],1000)
    def test_fx_exact_and_future(self):
        args=dict(currency="fixture-EUR",target="fixture-RUB",rate="101.25",rate_at=NOW,as_of=NOW,rate_ref="fixture-rate",source_scale=2,target_scale=2)
        self.assertEqual(convert_minor(100,**args)["amount_minor"],10125)
        with self.assertRaises(ContractError):convert_minor(100,**dict(args,rate_at=NOW+timedelta(seconds=1)))
    def test_cost_hour_zero(self):
        self.assertIsNone(cost_per_hour_minor(100,0,coverage_closed=True))
        self.assertEqual(cost_per_hour_minor(100,1800,coverage_closed=True),200)
        self.assertIsNone(cost_per_hour_minor(100,1800,coverage_closed=False))

def scenario(**kw):
    a=dict(scenario_id="fixture-sc",version=1,capacity=40,observed_peak=20,buffer=5,reserved=5,min_capacity=10,max_capacity=100,step=5,unit_cost_minor=100,currency="fixture-RUB",closed_complete=True,contract_allows_change=True,evidence_refs=["fixture-evidence"],data_mode="fixture")
    a.update(kw);return seat_scenario(**a)
class ScenarioTests(unittest.TestCase):
    def test_explicit_capacity_and_c10(self):
        x=scenario();self.assertEqual(x["proposed_result"]["capacity"],25);self.assertEqual(x["proposed_result"]["delta_cost_minor"],-1500);self.assertFalse(x["proposed_result"]["external_actions"]);self.assertIsNone(x["approval"])
        schema=json.loads((Path(__file__).resolve().parents[1]/"contracts/contracts.schema.json").read_text())
        jsonschema.Draft202012Validator({"$defs":schema["$defs"],"$ref":"#/$defs/C-10"}).validate(x)
    def test_blocked_cases(self):
        for kw in (dict(closed_complete=False),dict(contract_allows_change=False),dict(observed_peak=None),dict(observed_peak=110)):
            self.assertIsNone(scenario(**kw)["proposed_result"]["capacity"])
    def test_step_reserve_and_no_live(self):
        self.assertEqual(scenario(reserved=37)["proposed_result"]["capacity"],40)
        with self.assertRaises(ContractError):scenario(data_mode="observed")

TODAY=date(2026,12,26)
def series():
    return [dict(data_mode="fixture",series_key="fixture",day=TODAY-timedelta(days=8-i),recorded_day=TODAY-timedelta(days=7-i),revision=1,day_status="closed",value=i+1) for i in range(8)]
def predict(rows,**kw):
    args=dict(as_of=TODAY,horizon=3,holdout=2,season=2,method="naive",minimum_train=3,series_key="fixture");args.update(kw);return forecast_baseline(rows,**args)
class ForecastTests(unittest.TestCase):
    def test_naive_rolling_holdout(self):
        x=predict(series());self.assertEqual(x["mae"],1);self.assertEqual(x["rmse"],1);self.assertEqual([r["value"] for r in x["predictions"]],[8,8,8])
    def test_seasonal(self):
        x=predict(series(),method="seasonal");self.assertEqual(x["mae"],2);self.assertEqual([r["value"] for r in x["predictions"]],[7,8,7])
    def test_provisional_or_missing(self):
        s=series();s[-1]["day_status"]="provisional";self.assertEqual(predict(s)["status"],"insufficient_history")
        self.assertEqual(predict(series()[:-1])["status"],"insufficient_history")
    def test_late_revision_not_used_in_historical_prediction(self):
        s=series();late=dict(s[5],revision=2,recorded_day=TODAY,value=99)
        self.assertEqual(predict([*s,late])["mae"],1)
    def test_unknown_and_mixed(self):
        s=series();s[2]["value"]=None;self.assertEqual(predict(s)["status"],"insufficient_history")
        with self.assertRaises(ContractError):predict([*series(),dict(series()[0],series_key="other")])
def assess(current=None,**kw):
    a=dict(organization="fixture-org",source="SRC-SESS",channel="SESS-FLEX",rule_id="fixture-rule",subject="fixture-pool",used=10,capacity=10,threshold_percent=90,now=NOW,suppress_seconds=60,escalate_seconds=180,enabled=True,data_mode="fixture");a.update(kw);return evaluate(current,**a)
class IncidentTests(unittest.TestCase):
    def test_unknown_and_disabled(self):
        self.assertEqual(assess(capacity=None),(None,"unknown"));self.assertEqual(assess(capacity=0),(None,"unknown"));self.assertEqual(assess(enabled=False),(None,"disabled"))
    def test_suppress_escalate_ack_resolve(self):
        a,r=assess();self.assertEqual(r,"local_open")
        a,r=assess(a,now=NOW+timedelta(seconds=20));self.assertEqual(r,"suppressed");self.assertEqual(a.notices,1)
        a,r=assess(a,now=NOW+timedelta(seconds=180));self.assertEqual(r,"local_escalation")
        a=acknowledge(a,NOW+timedelta(seconds=181));a,r=assess(a,now=NOW+timedelta(seconds=200));self.assertEqual(r,"acknowledged")
        a,r=assess(a,used=0,now=NOW+timedelta(seconds=201));self.assertEqual(a.status,"resolved")
    def test_channel_isolation(self):
        a,_=assess()
        with self.assertRaises(ContractError):assess(a,source="SRC-GUARD",channel="GUARD")
FIELDS=frozenset(("organization_id","department_id","data_mode","day_status","value"))
def principal(dept):
    return FixturePrincipal("fixture-principal",(FixtureGrant("export","fixture-org",dept,FIELDS),))
def report():
    rows=[dict(organization_id="fixture-org",department_id=d,data_mode="fixture",day_status="provisional",value=i) for i,d in enumerate(("a","b"))]
    return snapshot_report(principal("a"),rows,fields=["value"],filters={},data_version="fixture-v1",metric_versions={"test":"v1"},report_id="fixture-r")
class ReportTests(unittest.TestCase):
    def test_snapshot_scope_and_maturity(self):
        payload,digest=report();x=json.loads(deliver_json(principal("a"),payload,digest));self.assertEqual(x["rows"],[{"value":0,"day_status":"provisional"}])
        self.assertEqual(report(),(payload,digest))
    def test_changed_scope_and_tamper_rejected(self):
        payload,digest=report()
        with self.assertRaises(ContractError):deliver_json(principal("b"),payload,digest)
        with self.assertRaises(ContractError):deliver_json(principal("a"),payload+b" ",digest)
