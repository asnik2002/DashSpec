from __future__ import annotations
import json
import shutil
import sys
import tempfile
import unittest
from datetime import datetime,timezone
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"src"));sys.path.insert(0,str(ROOT))
from dashspec.core import ContractError
from dashspec.source_adapters import (
    normalize_poll,batch_evidence,guardant_gcc_session_request,normalize_guardant_pages,
    flexlm_count_command,normalize_flexlm_counts
)
from tools.sql_migration_plan import load_plan,render

FIX=json.loads((ROOT/"tests/fixtures/source_samples.json").read_text(encoding="utf-8"))
MAP={"user_name":"employee","computer_name":"workstation","executable_name":"exe","sample_time":"t","cpu_percent":"cpu"}
NOW=datetime(2026,12,26,12,tzinfo=timezone.utc)
def pol(row,**kwargs):return normalize_poll(row,timezone_name=kwargs.pop("timezone_name","Europe/Moscow"),received_at=kwargs.pop("received_at",NOW),field_map=MAP,fixture=True,**kwargs)

class MigrationPlanTests(unittest.TestCase):
    def test_manifest_and_deterministic_render(self):
        plan=load_plan()
        self.assertEqual(len(plan),3)
        out=render("DashSpec_Test_Foundation")
        self.assertEqual(out,render("DashSpec_Test_Foundation"))
        for ent in plan:self.assertIn(ent["sha256"],out)
        self.assertIn("sp_getapplock",out)
        self.assertIn("ROLLBACK TRANSACTION",out)
        self.assertIn("Migration history has a gap",out)
        self.assertIn("IF NOT EXISTS(SELECT 1 FROM dbmeta.migration_history",out)
    def test_target_database_guard(self):
        for name in ("master","production","DashSpec_Test_x'; DROP DATABASE x;--","DashSpec_Test_"):
            with self.subTest(name=name),self.assertRaises(ValueError):render(name)
    def test_checksum_and_unmanifested_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"migration"
            shutil.copytree(ROOT/"sql/migrations",root)
            p=root/"0001_core.sql";old=p.read_bytes();p.write_bytes(old+b"\n-- alteration")
            with self.assertRaisesRegex(ValueError,"checksum"):load_plan(root)
            p.write_bytes(old);(root/"9999_extra.sql").write_text("SELECT 1")
            with self.assertRaisesRegex(ValueError,"unmanifested"):load_plan(root)

class PollTests(unittest.TestCase):
    def test_five_fields_and_zero_null(self):
        self.assertTrue(FIX["synthetic"])
        a,b,c=map(pol,FIX["poll"])
        self.assertEqual(a["event_time_utc"],"2026-12-26T05:00:00Z")
        self.assertEqual(a["normalized"]["cpu_percent"],"0.0000")
        self.assertEqual(b["normalized"]["cpu_percent"],"12.5000")
        self.assertIsNone(c["normalized"]["cpu_percent"])
        self.assertEqual(a["day_status"],"provisional")
        self.assertEqual(a["key_kind"],"provisional")
        self.assertIsNone(a["source_record_id"])
    def test_no_rounding_or_guessing(self):
        for t in ("2026-12-26T08:01:00","2026-12-26T08:00:01","2026-12-26T08:00:00.1","2026-12-26T08:00:00Z"):
            with self.subTest(t=t),self.assertRaises(ContractError):pol({**FIX["poll"][0],"t":t})
        for cpu in (True,-1,101,"NaN","0.00001","Infinity"):
            with self.subTest(cpu=cpu),self.assertRaises(ContractError):pol({**FIX["poll"][0],"cpu":cpu})
        with self.assertRaises(ContractError):pol(FIX["poll"][0],timezone_name="Unknown/Zone")
        with self.assertRaises(ContractError):pol({k:v for k,v in FIX["poll"][0].items() if k!="cpu"})
    def test_dst_ambiguity(self):
        for stamp in ("2026-10-25T02:30:00","2026-03-29T02:30:00"):
            with self.assertRaises(ContractError):pol({**FIX["poll"][0],"t":stamp},timezone_name="Europe/Berlin")
        a=pol({**FIX["poll"][0],"t":"2026-10-25T02:30:00+02:00"},timezone_name="Europe/Berlin")
        b=pol({**FIX["poll"][0],"t":"2026-10-25T02:30:00+01:00"},timezone_name="Europe/Berlin")
        self.assertNotEqual(a["event_key"],b["event_key"])
    def test_repeated_batches_ambiguity_and_late(self):
        a=pol(FIX["poll"][0])
        later=pol(FIX["poll"][0],received_at=datetime(2026,12,27,10,tzinfo=timezone.utc))
        self.assertEqual((a["event_key"],a["content_hash"]),(later["event_key"],later["content_hash"]))
        self.assertEqual(later["day_status"],"awaiting_close")
        changed=pol({**FIX["poll"][0],"cpu":5})
        self.assertEqual(a["event_key"],changed["event_key"])
        self.assertNotEqual(a["content_hash"],changed["content_hash"])
        evidence=batch_evidence([a,a,changed])
        self.assertEqual(len(evidence),2)
        self.assertEqual(sum(e["occurrence_count"] for e in evidence),3)
        self.assertEqual({e["identity_quality"] for e in evidence},{"conflict"})
        self.assertEqual(batch_evidence([a]),batch_evidence([later]))
    def test_stable_source_id_only_if_supplied(self):
        a=pol(FIX["poll"][0],source_record_id="fixture-row-1")
        b=pol({**FIX["poll"][0],"cpu":5},source_record_id="fixture-row-1")
        self.assertEqual(a["key_kind"],"source_record")
        self.assertEqual(a["event_key"],b["event_key"])
        self.assertNotEqual(a["content_hash"],b["content_hash"])

class SourceTests(unittest.TestCase):
    def test_guardant_get_complete_and_missing(self):
        req=guardant_gcc_session_request(2,100)
        self.assertEqual(req,{"method":"GET","path":"/v1.0/lm/sessions","query":{"page":2,"limit":100}})
        g=normalize_guardant_pages([(FIX["guardant_gcc"],1)],observed_at=NOW,fixture=True)
        self.assertEqual(g[0]["source_id"],"SRC-GUARD")
        self.assertEqual(g[0]["unit"],"session")
        self.assertEqual(g[0]["computer_name"],"fixture-pc-A")
        self.assertEqual(normalize_guardant_pages([({"sessions":[]},0)],observed_at=NOW),[])
        for bad in ([(FIX["guardant_gcc"],2)],[(FIX["guardant_gcc"],2),(FIX["guardant_gcc"],2)],[({"status":{"code":401}},0)]):
            with self.assertRaises(ContractError):normalize_guardant_pages(bad,observed_at=NOW)
        with self.assertRaises(ContractError):guardant_gcc_session_request(0,100)
    def test_flex_count_only(self):
        command=flexlm_count_command(r"C:\fixture\lmutil.exe","27000@fixture-host","CAD_TEST",15,count_only_supported=True)
        self.assertEqual(command[1:],["lmstat","-c","27000@fixture-host","-f","CAD_TEST","--no-user-info","-t","15"])
        g=normalize_flexlm_counts(FIX["flexlm"],exit_code=0,observed_at=NOW,feature="CAD_TEST",pool_ref="fixture-pool",fixture=True)
        self.assertEqual((g["source_id"],g["channel_id"],g["issued_count"],g["used_count"]),("SRC-SESS","SESS-FLEX",12,3))
        zero=normalize_flexlm_counts(FIX["flexlm"].replace("3 licenses in use","0 licenses in use"),exit_code=0,observed_at=NOW,feature="CAD_TEST",pool_ref="fixture-pool")
        self.assertEqual(zero["used_count"],0)
    def test_flex_failure_and_partial_not_zero(self):
        for output in ("Cannot connect", "", FIX["flexlm"]+"\nError: timeout",FIX["flexlm"]+FIX["flexlm"],FIX["flexlm"].replace("CAD_TEST","OTHER")):
            with self.subTest(output=output),self.assertRaises(ContractError):
                normalize_flexlm_counts(output,exit_code=0,observed_at=NOW,feature="CAD_TEST",pool_ref="fixture-pool")
        with self.assertRaises(ContractError):normalize_flexlm_counts(FIX["flexlm"],exit_code=1,observed_at=NOW,feature="CAD_TEST",pool_ref="fixture-pool")
        for args in (("lmutil", "27000@fixture-host","CAD_TEST",15,True),("/fixture/lmutil","27000@fixture-host","CAD_TEST",15,False),("/fixture/lmutil","27000@fixture-host","-a",15,True)):
            with self.assertRaises(ContractError):flexlm_count_command(*args[:4],count_only_supported=args[4])
if __name__=="__main__":unittest.main()
