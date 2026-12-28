import argparse
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from dashspec.pilot_diagnostics import (connection_policy, diagnose, classify_odbc_error,
                                        parse_connection_string, run_cli)

DRIVER="ODBC Driver 18 for SQL Server"
PROFILE="Driver={"+DRIVER+"};Server=tcp:approved.example,1433;Database=Programs;Encrypt=yes;TrustServerCertificate=no;Trusted_Connection=yes;"
ENV={"DASHSPEC_PROGRAMS_ODBC":PROFILE}

class Fake:
    def __init__(self):
        self.calls=[]; self.closed=0
        self.database="Programs"; self.permissions=[("SELECT",)]
    def cursor(self):return self
    def execute(self,sql,*params): self.calls.append((sql,params))
    def fetchone(self):return (self.database,*([0]*14))
    def fetchall(self):
        sql=self.calls[-1][0]
        if "'SERVER'" in sql:return [("CONNECT SQL",)]
        if "'DATABASE'" in sql:return [("CONNECT",)]
        if "'OBJECT'" in sql:return self.permissions
        if "sys.columns" in sql:return [("ObservedAt","datetime2",8,27,7,False),("UserName","nvarchar",256,0,0,True)]
        raise AssertionError("unexpected query")
    def close(self):self.closed+=1

class DiagnosticsTest(unittest.TestCase):
    def check(self,**kw):
        return diagnose(source="programs",database="Programs",env=ENV,driver_inventory=lambda:[DRIVER],**kw)
    def test_local_pass_never_connects(self):
        def forbidden(*a,**kw):self.fail("connection attempted")
        self.assertEqual(self.check(local_only=True,connector=forbidden)["stage"],"local_configuration_only")
        self.assertEqual(self.check(connector=forbidden)["stage"],"approval")
    def test_driver_absent_and_unconfigured(self):
        result=diagnose(source="programs",database="Programs",env=ENV,driver_inventory=lambda:[],local_only=True)
        self.assertEqual(result["reason"],"configured_driver_not_installed")
        self.assertEqual(diagnose(source="utilities",database="Utilities",env={},local_only=True)["status"],"NOT RUN")
    def test_connection_policy(self):
        self.assertEqual(connection_policy(PROFILE,"Programs"),DRIVER)
        for variant in [PROFILE+"Encrypt=no;",PROFILE.replace("Encrypt=yes","Encrypt=no"),PROFILE.replace("Certificate=no","Certificate=yes"),PROFILE+"DSN=some;",PROFILE+"UID=some;PWD=some;",PROFILE.replace("Database=Programs","Database=Other")]:
            with self.subTest(variant=variant),self.assertRaises(ValueError):connection_policy(variant,"Programs")
        self.assertEqual(parse_connection_string("UID=test;PWD={a;b}}c};")["pwd"],"a;b}c")
        self.assertEqual(connection_policy(PROFILE.replace("Trusted_Connection=yes","UID=test;PWD={fake;only}"),"Programs"),DRIVER)
    def test_database_only_and_column_inventory(self):
        f=Fake(); r=self.check(approved=True,connector=lambda *a,**kw:lambda:f)
        self.assertEqual(r["stage"],"database_metadata_only");self.assertEqual(len(f.calls),3);self.assertEqual(f.closed,2)
        f=Fake();r=self.check(approved=True,schema="dbo",object_name="Approved",connector=lambda *a,**kw:lambda:f)
        self.assertEqual(r["stage"],"column_metadata_only");self.assertEqual(len(r["columns"]),2)
        self.assertEqual(f.calls[-1][1],("dbo","Approved"))
        self.assertTrue(all(sql.startswith("SELECT ") for sql,_ in f.calls))
        self.assertFalse(r["production_ready"])
    def test_reject_permissions_and_unknown_database(self):
        f=Fake();f.permissions.append(("UPDATE",));r=self.check(approved=True,schema="dbo",object_name="Approved",connector=lambda *a,**kw:lambda:f)
        self.assertEqual(r["stage"],"object_permissions");self.assertEqual(len(f.calls),4)
        f=Fake();f.database="Other";r=self.check(approved=True,connector=lambda *a,**kw:lambda:f)
        self.assertEqual(r["stage"],"database_identity");self.assertEqual(len(f.calls),1)
    def test_diagnostic_categorizes_without_raw_error(self):
        for error,reason in [(Exception("28000","Login failed (18456) secret"),"authentication"),(Exception("08001","certificate secret"),"tls_or_certificate"),(Exception("HYT00","secret"),"timeout"),(Exception("08001","host secret"),"network_or_server_connection"),(Exception("IM002","secret"),"odbc_driver_or_bitness"),(Exception("42000","secret"),"sql_permission_or_statement")]:
            self.assertEqual(classify_odbc_error(error),reason)
            def fail():raise error
            r=self.check(approved=True,connector=lambda *a,**kw:fail)
            self.assertEqual(r["reason"],reason);self.assertNotIn("secret",json.dumps(r))
    def test_local_file_explicit_and_no_console_names(self):
        args=argparse.Namespace(source="programs",database="Programs",schema="dbo",object_name="Approved",approved=True,local_only=False,metadata_out=None)
        report={"status":"PASS","stage":"column_metadata_only","columns":[{"name":"PrivateColumn"}]}
        output=[]
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)/"repo";root.mkdir()
            with patch("dashspec.pilot_diagnostics.diagnose",return_value=report.copy()):
                self.assertEqual(run_cli(args,forbidden_root=root,emit=output.append),0)
                self.assertNotIn("PrivateColumn",json.dumps(output))
            args.metadata_out=root/"forbidden.json"
            self.assertEqual(run_cli(args,forbidden_root=root,emit=output.append),2)
            args.metadata_out=Path(temp)/"metadata.json"
            with patch("dashspec.pilot_diagnostics.diagnose",return_value=report.copy()):
                self.assertEqual(run_cli(args,forbidden_root=root,emit=output.append),0)
            self.assertIn("PrivateColumn",args.metadata_out.read_text())
            self.assertEqual(run_cli(args,forbidden_root=root,emit=output.append),2)
