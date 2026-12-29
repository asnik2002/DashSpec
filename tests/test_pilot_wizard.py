import argparse
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from dashspec.pilot_wizard import run, inspect_mapping, run_cli, validate_profile
from dashspec.pilot_diagnostics import diagnose
from dashspec.pilot_preflight import preflight

DRIVER="ODBC Driver 18 for SQL Server"
ENV={"DASHSPEC_PROGRAMS_ODBC":f"Driver={{{DRIVER}}};Server=approved.example;Database=ExamplePrograms;Encrypt=yes;TrustServerCertificate=no;Trusted_Connection=yes;"}

def profile():
    return {d:{"database":"Example"+d.capitalize(),"schema":"dbo","object":"ApprovedView",
               "columns":{}} for d in ("programs","utilities")}

def column(name,kind,nullable=False):
    return {"name":name,"sql_type":kind,"nullable":nullable}

class Fake:
    def __init__(self, wrong_case=False):
        self.calls=[];self.closed=0;self.wrong_case=wrong_case
    def cursor(self):return self
    def close(self):self.closed+=1
    def execute(self,sql,*params):self.calls.append((sql,params))
    def fetchone(self):return ("ExamplePrograms",*([0]*14))
    def fetchall(self):
        q=self.calls[-1][0]
        if "'SERVER'" in q:return [("CONNECT SQL",)]
        if "'DATABASE'" in q:return [("CONNECT",)]
        if "'OBJECT'" in q:return [("SELECT",)]
        if "sys.indexes" in q:return [("dbo","ApprovedView",1,True,1,"EventId")]
        if "sys.columns" in q:return [("EventId","bigint",8,19,0,False,"dbo","approvedview" if self.wrong_case else "ApprovedView")]
        if "sys.objects" in q:return [("dbo","ApprovedView","V ")]
        raise AssertionError()

class WizardTests(unittest.TestCase):
    def test_local_default_no_metadata_network(self):
        def fake(**kwargs):
            self.assertTrue(kwargs["local_only"])
            self.assertNotIn("schema",kwargs)
            return {"status":"PASS","stage":"local_configuration_only"}
        a,b=run(profile(),diagnostic=fake)
        self.assertEqual(a["status"],"PASS")
        self.assertFalse(a["production_ready"])
        self.assertNotIn("ExamplePrograms",json.dumps(a))

    def test_inventory_and_exact_keys(self):
        f=Fake()
        a=diagnose(source="programs",database="ExamplePrograms",schema="dbo",approved=True,inventory=True,
                    env=ENV,driver_inventory=lambda:[DRIVER],connector=lambda *a,**kw:lambda:f)
        self.assertEqual(a["objects"],[{"name":"ApprovedView","kind":"V"}])
        self.assertEqual(f.calls[-1][1],("dbo",))
        f=Fake()
        a=diagnose(source="programs",database="ExamplePrograms",schema="dbo",object_name="ApprovedView",
                    approved=True,key_metadata=True,env=ENV,driver_inventory=lambda:[DRIVER],connector=lambda *a,**kw:lambda:f)
        self.assertEqual(a["keys"],[{"primary":True,"columns":["EventId"]}])
        self.assertTrue(all(q.startswith("SELECT ") for q,p in f.calls))
        self.assertEqual(f.closed,2)
        f=Fake(wrong_case=True)
        a=diagnose(source="programs",database="ExamplePrograms",schema="dbo",object_name="ApprovedView",
                    approved=True,key_metadata=True,env=ENV,driver_inventory=lambda:[DRIVER],connector=lambda *a,**kw:lambda:f)
        self.assertEqual(a["stage"],"column_metadata")
        self.assertEqual(a["status"],"BLOCKED")

    def test_mapping_hints_never_approve(self):
        cols=[column("EventId","bigint"),column("ObservedAt","datetime2"),column("Program","nvarchar"),column("UserName","nvarchar"),column("HostName","nvarchar")]
        keys=[{"primary":True,"columns":["EventId"]}]
        a=inspect_mapping("programs",{},cols,keys)
        self.assertEqual(a["fields"]["record_id"]["candidates"],["EventId"])
        self.assertFalse(a["structural_mapping_complete"])
        selected={"record_id":"EventId","event_time":"ObservedAt","product":"Program","user":"UserName","device":"HostName"}
        a=inspect_mapping("programs",selected,cols,keys)
        self.assertTrue(a["structural_mapping_complete"])
        self.assertFalse(a["incremental_read_approved"])
        a=inspect_mapping("programs",selected,cols,[{"primary":True,"columns":["EventId","HostName"]}])
        self.assertIn("record_id",a["blocking_fields"])
        selected["event_time"]="observedat"
        self.assertEqual(inspect_mapping("programs",selected,cols,keys)["fields"]["event_time"]["status"],"missing_exact_column")

    def test_utility_without_id_no_fake_key(self):
        cols=[column("DayTime","datetime2"),column("Func","nvarchar",True),column("DeltaTime","int")]
        result=inspect_mapping("utilities",{"utility":"Func","record_id":"DeltaTime"},cols,[])
        self.assertEqual(result["fields"]["record_id"]["status"],"unconfirmed_unique_nonnull_key")
        self.assertEqual(result["fields"]["record_id"]["candidates"],[])
        self.assertIn("duration_units",result["semantic_confirmation_required"])
        self.assertEqual(result["fields"]["utility"]["status"],"nullable_requires_rule")

    def test_review_redacts_metadata(self):
        def fake(**kw):
            return {"status":"PASS","stage":"column_metadata_only","columns":[column("SecretField","int")],"keys":[]}
        public,private=run(profile(),approved=True,diagnostic=fake)
        self.assertNotIn("SecretField",json.dumps(public))
        self.assertIn("SecretField",json.dumps(private))
        self.assertEqual(public["status"],"BLOCKED")

    def test_reason_specific_handoff_and_no_raw_error(self):
        def fake(**kw):
            return {"status":"BLOCKED","stage":"connection",
                    "reason":"authentication" if kw["source"]=="programs" else "secret-server.example password=secret"}
        public,_=run(profile(),approved=True,diagnostic=fake)
        a,b=public["sources"]["programs"],public["sources"]["utilities"]
        self.assertEqual(a["action_code"],"verify_execution_identity")
        self.assertEqual(a["responsible_role"],"IT_DBA")
        self.assertIn("Windows",a["next_step_ru"])
        self.assertEqual(b["reason"],"unclassified_driver_error")
        self.assertNotIn("secret",json.dumps(public))
        self.assertTrue(all(not x["automatic_retry_allowed"] and not x["production_ready"] for x in (a,b)))
    def test_connection_failure_actions_are_distinct(self):
        for reason,action in [("tls_or_certificate","verify_certificate"),
                              ("odbc_driver_or_bitness","validate_odbc_driver"),
                              ("timeout","review_timeout"),
                              ("database_access","verify_database_access"),
                              ("network_or_server_connection","verify_approved_endpoint")]:
            public,_=run(profile(),approved=True,diagnostic=lambda **_:{"status":"BLOCKED","stage":"connection","reason":reason})
            self.assertEqual(public["sources"]["programs"]["action_code"],action)
            self.assertEqual(public["status"],"BLOCKED")

    def test_profile_and_output_guards(self):
        p=profile();p["programs"]["object"]=None;p["programs"]["columns"]={"user":"UserName"}
        with self.assertRaises(ValueError):validate_profile(p)
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/"repo";root.mkdir();source=Path(d)/"profile.json";source.write_text(json.dumps(profile()))
            args=argparse.Namespace(profile=source,approved=True,private_out=root/"output.json")
            with patch("dashspec.pilot_wizard.run") as fake:
                self.assertEqual(run_cli(args,forbidden_root=root,emit=lambda _:None),2);fake.assert_not_called()

    def test_inventory_limit_and_approval(self):
        f=Fake()
        def too_many():
            if "sys.objects" in f.calls[-1][0]:
                return [("dbo",f"Object{i}","U") for i in range(257)]
            return Fake.fetchall(f)
        f.fetchall=too_many
        result=diagnose(source="programs",database="ExamplePrograms",schema="dbo",approved=True,inventory=True,
                        env=ENV,driver_inventory=lambda:[DRIVER],connector=lambda *a,**kw:lambda:f)
        self.assertEqual(result["stage"],"object_inventory")
        self.assertEqual(result["status"],"BLOCKED")
        self.assertNotIn("objects",result)
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/"repo";root.mkdir();source=Path(d)/"profile.json";source.write_text(json.dumps(profile()))
            args=argparse.Namespace(profile=source,approved=True,private_out=None)
            with patch("dashspec.pilot_wizard.run") as fake:
                self.assertEqual(run_cli(args,forbidden_root=root,emit=lambda _:None),2);fake.assert_not_called()

    def test_preflight_real_path_rejects_insecure_profile(self):
        p=profile()
        for d in p:
            p[d]["columns"]={k:k for k in ("record_id","event_time","user","device","product" if d=="programs" else "utility")}
        env={"DASHSPEC_PROGRAMS_ODBC":ENV["DASHSPEC_PROGRAMS_ODBC"].replace("Encrypt=yes","Encrypt=no")}
        self.assertEqual(preflight(p,env)["sources"]["programs"]["reason"],"tls_required")


if __name__=="__main__":unittest.main()
