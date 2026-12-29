import hashlib
import sqlite3
import tempfile
import unittest
from datetime import date,timedelta
from pathlib import Path

from dashspec.core import ContractError
from dashspec.lab_snapshot import FIELDS
from dashspec.lab_license import SEMANTICS,license_report,read_sqlite_entitlements,read_postgres_entitlements

ASOF=date(2026,12,1)
CAT=[{"id":1,"name":"DEMO CAD","purchased":12},{"id":2,"name":"DEMO Unused","purchased":None}]
ENT=[{"id":1,"product":1,"capacity":10,"valid_from":"2025-01-01","valid_to":None}]
def evidence(count=365):
    return {"scope":"synthetic-lab-seat-daily","data_mode":"fixture","source_id":"SRC-SESS","channel_id":"SESS-FLEX","unit":"concurrent_seat",
            "rows":[{"product_id":1,"day":(ASOF-timedelta(days=i)).isoformat(),"recorded_day":(ASOF-timedelta(days=i-1)).isoformat(),
                     "revision":1,"peak":10 if i in (350,351) else 8,"coverage":1,"day_status":"closed"} for i in range(count,0,-1)]}

class LicenseTests(unittest.TestCase):
    def test_no_usage_and_unused_catalog_stays_visible(self):
        a,b=license_report(CAT,ENT,ASOF)["rows"]
        self.assertEqual(a["effective_capacity"],10);self.assertTrue(a["catalog_mismatch"])
        self.assertIsNone(a["annual_peak"]);self.assertIsNone(a["gap_scenario"])
        self.assertIsNone(a["support_due"]);self.assertIsNone(b["effective_capacity"])
        self.assertEqual(b["forecast_status"],"insufficient_evidence")
    def test_full_year_coverage_and_buffer(self):
        a=license_report(CAT,ENT,ASOF,evidence())["rows"][0]
        self.assertEqual(a["days_known_365"],365);self.assertEqual(a["annual_peak"],10)
        self.assertEqual(a["half_year_peak"],8);self.assertEqual(a["saturation_days"],2)
        self.assertEqual(a["baseline_peak_30"],8);self.assertTrue(a["buffer_5pct"])
        self.assertEqual(a["scenario_required"],11);self.assertEqual(a["gap_annual"],0)
        self.assertEqual(a["gap_scenario"],1);self.assertEqual(a["forecast_status"],"synthetic_scenario")
    def test_missing_day_and_incomplete_revisions_are_not_zero(self):
        e=evidence();r=e["rows"][-1]
        e["rows"].append(dict(r,revision=2,coverage=.5))
        a=license_report(CAT,ENT,ASOF,e)["rows"][0]
        self.assertEqual(a["days_known_365"],364);self.assertIsNone(a["annual_peak"])
        self.assertIsNone(a["scenario_required"])
    def test_half_year_only_baseline_no_purchase(self):
        a=license_report(CAT,ENT,ASOF,evidence(183))["rows"][0]
        self.assertEqual(a["forecast_status"],"baseline_only")
        self.assertEqual(a["half_year_peak"],8);self.assertIsNone(a["gap_scenario"])
    def test_expiry_overlap_and_zero(self):
        e=[{"id":1,"product":1,"capacity":10,"valid_from":"2025-01-01","valid_to":"2026-12-01"}]
        self.assertIsNone(license_report(CAT,e,ASOF)["rows"][0]["effective_capacity"])
        e.append({"id":2,"product":1,"capacity":0,"valid_from":"2026-12-01","valid_to":"2027-01-01"})
        a=license_report(CAT,e,ASOF)["rows"][0];self.assertEqual(a["effective_capacity"],0);self.assertEqual(a["days_to_expiry"],31)
        e.append({"id":3,"product":1,"capacity":9,"valid_from":"2026-12-01","valid_to":None})
        a=license_report(CAT,e,ASOF)["rows"][0];self.assertEqual(a["entitlement_status"],"ambiguous");self.assertIsNone(a["effective_capacity"])
    def test_reject_poll_and_conflicting_revisions(self):
        d=evidence();d["channel_id"]="POLL"
        with self.assertRaises(ContractError):license_report(CAT,ENT,ASOF,d)
        d=evidence();d["rows"].append(dict(d["rows"][-1],peak=9))
        with self.assertRaises(ContractError):license_report(CAT,ENT,ASOF,d)
    def test_asof_revision_and_no_future_evidence(self):
        d=evidence();d["rows"].append(dict(d["rows"][-1],revision=2,peak=99,recorded_day="2026-12-02"))
        a=license_report(CAT,ENT,ASOF,d)["rows"][0]
        self.assertEqual(a["annual_peak"],10)
    def test_read_exact_mapping_and_source_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"source.sqlite"
            with sqlite3.connect(path) as c:
                c.executescript("""
                  CREATE TABLE catalog(id INTEGER PRIMARY KEY,name TEXT,[group] TEXT,purchased INTEGER);
                  INSERT INTO catalog VALUES(1,'DEMO CAD','demo',12);
                  CREATE TABLE entitlement(EntId INTEGER PRIMARY KEY,AppId INTEGER,Seats INTEGER,FromDate TEXT,ToDate TEXT);
                  INSERT INTO entitlement VALUES(1,1,10,'2025-01-01',NULL);
                """)
            profile={"scope":"synthetic-lab",**{k:{"schema":"fixture","table":k,"columns":{v:v for v in values}} for k,values in FIELDS.items()}}
            m={"scope":"synthetic-lab-license","semantics":SEMANTICS,"table":"entitlement","columns":{"id":"EntId","product":"AppId","capacity":"Seats","valid_from":"FromDate","valid_to":"ToDate"}}
            before=hashlib.sha256(path.read_bytes()).digest()
            catalog,ent=read_sqlite_entitlements(profile,m,path,ASOF)
            self.assertEqual(license_report(catalog,ent,ASOF)["rows"][0]["effective_capacity"],10)
            self.assertEqual(before,hashlib.sha256(path.read_bytes()).digest())
            m["columns"]["id"]="entid"
            with self.assertRaises(ContractError):read_sqlite_entitlements(profile,m,path,ASOF)
    def test_postgres_read_only_exact_mapping(self):
        from test_lab_postgres import Fake,PROFILE,P,CAT as PG_CAT
        class LicenseFake(Fake):
            def execute(self,sql,params=()):
                if len(params)==2 and params[1]=="entitlement":
                    self.calls.append((sql,params))
                    if "information_schema.tables" in sql:self.rows=[{"table_type":"BASE TABLE"}]
                    elif "information_schema.columns" in sql:self.rows=[{"column_name":x} for x in ("EntId","AppId","Seats","FromDate","ToDate")]
                    elif "pg_catalog.pg_index" in sql:self.rows=[{"column_name":"EntId"}]
                    else:raise AssertionError(sql)
                    return self
                if 'FROM "demo"."entitlement"' in sql:
                    self.calls.append((sql,params));self.rows=ENT;return self
                return super().execute(sql,params)
        m={"scope":"synthetic-lab-license","semantics":SEMANTICS,"table":"entitlement","columns":{"id":"EntId","product":"AppId","capacity":"Seats","valid_from":"FromDate","valid_to":"ToDate"}}
        f=LicenseFake(P)
        catalog,ent=read_postgres_entitlements(PROFILE,m,P,"lab_user",5432,ASOF,connector=lambda *_:f)
        self.assertEqual(license_report(catalog,ent,ASOF),license_report(PG_CAT,ENT,ASOF))
        self.assertTrue(f.closed and all(sql.startswith("SELECT ") for sql,_ in f.calls))
        self.assertIn('ORDER BY "EntId" LIMIT %s',f.calls[-1][0])
        for wrong in (True,False):
            f=LicenseFake(P,wrong=wrong)
            bad=dict(m,columns=dict(m["columns"],id="entid"))
            with self.assertRaises(ContractError):
                read_postgres_entitlements(PROFILE,m if wrong else bad,P,"lab_user",5432,ASOF,connector=lambda *_:f)
            self.assertTrue(f.closed)
    def test_invalid_entitlement_links_and_units(self):
        for row in [dict(ENT[0],product=9),dict(ENT[0],valid_to="2024-01-01"),dict(ENT[0],capacity=-1)]:
            with self.assertRaises(ContractError):license_report(CAT,[row],ASOF)
        d=evidence();d["unit"]="token"
        with self.assertRaises(ContractError):license_report(CAT,ENT,ASOF,d)

if __name__=="__main__":unittest.main()
