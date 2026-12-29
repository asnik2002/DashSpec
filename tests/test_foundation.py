import copy
import json
import subprocess
import sys
import unittest
import tempfile
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker
from jsonschema.exceptions import ValidationError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"src"))
sys.path.insert(0,str(ROOT))
from dashspec.core import (ContractError, load_registry, navigation, require_version, validate_source,
                           validate_number, effective_settings, page)
from tools.release_gate import evaluate, REQUIRED
from tools.generate_fixtures import observations
from tools.check_sensitive import categories

def read(path):
    return json.loads((ROOT/path).read_text(encoding="utf-8"))

class ContractTests(unittest.TestCase):
    def setUp(self):
        self.schemas=read("contracts/contracts.schema.json")
        self.examples=read("tests/fixtures/contracts.json")
    def validate(self, key, value):
        schema={**self.schemas,"$ref":f"#/$defs/{key}"}
        Draft202012Validator(schema,format_checker=FormatChecker()).validate(value)
    def test_all_eleven_contracts(self):
        Draft202012Validator.check_schema(self.schemas)
        self.assertTrue(self.examples["synthetic"])
        self.assertEqual({k for k in self.schemas["$defs"] if k.startswith("C-")},{f"C-{i:02}" for i in range(1,12)})
        self.assertEqual(set(self.schemas["$defs"]),set(self.examples["contracts"]))
        for key, obj in self.examples["contracts"].items():
            with self.subTest(key=key):
                self.validate(key,obj)
    def test_required_each_contract(self):
        for key, obj in self.examples["contracts"].items():
            for field in self.schemas["$defs"][key]["required"]:
                with self.subTest(key=key,field=field):
                    bad=copy.deepcopy(obj); del bad[field]
                    with self.assertRaises(ValidationError): self.validate(key,bad)
    def test_openapi_refs_candidate(self):
        api=read("contracts/openapi.json")
        self.assertEqual(api["x-status"],"PROPOSED_NOT_FROZEN")
        def walk(node):
            if isinstance(node,dict):
                for k,v in node.items():
                    if k=="$ref":
                        file, fragment=v.split("#",1)
                        target=self.schemas if file=="contracts.schema.json" else api
                        for part in fragment.strip("/").split("/"):target=target[part]
                    else:walk(v)
            elif isinstance(node,list):
                for item in node:walk(item)
        walk(api)
    def test_invalid_timestamp_and_schema(self):
        sample=self.examples["contracts"]["C-02"]
        for k,v in (("event_time_utc","not-time"),("event_time_utc","2026-12-25T08:00:00+01:00"),("schema_version","9")):
            with self.subTest(field=k,value=v),self.assertRaises(ValidationError):
                self.validate("C-02",{**sample,k:v})
    def test_null_distinct_from_zero(self):
        sample=self.examples["contracts"]["C-05"]
        for v in (None,0,42.5):
            self.validate("C-05",{**sample,"value":v})
        with self.assertRaises(ValidationError): self.validate("C-05",{**sample,"value":"0"})
        with self.assertRaises(ContractError): validate_number(float("nan"))
    def test_source_channels_and_synthetic_generator(self):
        items=list(observations(self.examples["contracts"]["C-02"],12))
        self.assertEqual(items,list(observations(self.examples["contracts"]["C-02"],12)))
        self.assertEqual(len({e["event_id"] for e in items}),12)
        self.assertEqual(len({e["source_id"] for e in items}),3)
        for item in items:
            self.validate("C-02",item)
            validate_source(item["source_id"],item["channel_id"],fixture=True,profile="test")
        with self.assertRaises(ValidationError): self.validate("C-02",{**items[0],"source_id":"SRC-GUARD"})
        with self.assertRaises(ContractError):validate_source("SRC-GUARD","POLL",fixture=True,profile="test")
        with self.assertRaises(ContractError):validate_source("SRC-POLL","POLL",fixture=True,profile="production")

class CoreTests(unittest.TestCase):
    def test_registry_navigation_and_version(self):
        rows=load_registry(ROOT/"contracts/modules.json")
        self.assertEqual(len(rows),27)
        self.assertEqual(navigation(rows,set(),"test"),[])
        self.assertEqual(navigation(rows,{"M00"},"demo"),["M00"])
        with self.assertRaises(ContractError):navigation(rows,{"M01"},"test")
        with self.assertRaises(ContractError):navigation(rows,set(),"production")
        with self.assertRaises(ContractError):require_version("9")
    def test_offline_boot_and_production_rejection(self):
        executable=[sys.executable,"-m","dashspec"]
        for profile, code in (("test",0),("demo",0),("production",1)):
            env=__import__("os").environ.copy();env["PYTHONPATH"]=str(ROOT/"src")
            run=subprocess.run(executable+["--profile",profile],cwd=ROOT,env=env,capture_output=True,text=True)
            self.assertEqual(run.returncode,code,run.stderr)
            obj=json.loads(run.stdout)
            if code==0:
                self.assertEqual(obj["registered_modules"],27);self.assertEqual(obj["navigation"],[])
                self.assertFalse(obj["production_enabled"])
            else:self.assertEqual(obj["status"],"BLOCKED")
    def test_settings_inherit(self):
        d=read("contracts/settings.json")["definitions"]
        resolved=effective_settings(d,[{"ui.font_size":14},{"ui.font_size":18}])
        self.assertEqual(resolved["ui.font_size"],18)
        self.assertEqual(resolved["ingest.refresh_minutes"],5)
        for scope in ({"ui.font_size":-5},{"ui.font_size":True},{"secret_setting":1},{"ui.theme":"invalid"}):
            with self.assertRaises(ContractError):effective_settings(d,[scope])
    def test_page(self):
        self.assertEqual(page([1,2,3],0,2,10)["next_offset"],2)
        self.assertIsNone(page([1,2,3],2,2,10)["next_offset"])
        with self.assertRaises(ContractError):page([],0,100,10)
    def test_task_graph(self):
        tasks=read("docs/TASKS.json")["tasks"]; seen=set()
        self.assertEqual(len(tasks),38)
        for t in tasks:
            self.assertNotIn(t["task_id"],seen)
            self.assertTrue(set(t["depends_on"])<=seen,t["task_id"]); seen.add(t["task_id"])
        self.assertEqual({t["module_id"] for t in tasks},{f"M{i:02}" for i in range(27)})

class RepositoryTests(unittest.TestCase):
    def test_synthetic_token_detection(self):
        synthetic="gh"+"p_"+"X"*36
        self.assertIn("github-token",categories(synthetic))
        self.assertEqual(categories("fixture text"),[])
    def test_staged_local_file_blocked(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            subprocess.run(["git","init","-q"],cwd=p,check=True)
            (p/".env").write_text("FIXTURE=not-a-secret",encoding="utf-8")
            subprocess.run(["git","add",".env"],cwd=p,check=True)
            run=subprocess.run([sys.executable,str(ROOT/"tools/check_repo.py"),"--staged"],cwd=p,capture_output=True,text=True)
            self.assertEqual(run.returncode,1)
            self.assertIn("potential secret",run.stdout)

class GateTests(unittest.TestCase):
    def test_unrun_is_blocked(self):
        self.assertEqual(set(evaluate({}).values()),{"BLOCKED"})
    def test_critical_failure_blocks_all_later_gates(self):
        all_pass={k:"PASS" for checks in REQUIRED.values() for k in checks}
        self.assertEqual(set(evaluate(all_pass).values()),{"PASS"})
        all_pass["sql_load"]="FAIL"
        result=evaluate(all_pass)
        self.assertEqual(result["G2"],"PASS")
        self.assertEqual(result["G3"],"BLOCKED")
        self.assertEqual(result["G5"],"BLOCKED")
        all_pass["sql_load"]="NOT RUN"
        self.assertEqual(evaluate(all_pass)["G5"],"BLOCKED")
if __name__=="__main__":
    unittest.main()
