import copy
import json
import os
from pathlib import Path
import sqlite3
import tempfile
from threading import Barrier, Thread
import unittest

from dashspec.pilot_profile import load_profile, profile_status, read_mapping, restore_profile, save_profile

def mapping():
    return json.loads((Path(__file__).resolve().parents[1]/"deployment/pilot.example.json").read_text())

class ProfileTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name);self.package=self.root/"package";self.package.mkdir()
        self.store=self.root/"mapping.sqlite"
    def save(self,m=None,expected=0):
        return save_profile(self.store,mapping() if m is None else m,expected_revision=expected,forbidden_root=self.package)
    def test_persistence_idempotency_and_restore(self):
        self.assertEqual(profile_status(self.store,self.package,{})["status"],"NOT RUN")
        self.assertFalse(self.store.exists())
        self.assertEqual(self.save(),(1,True))
        self.assertEqual(self.save(expected=1),(1,False))
        changed=mapping();changed["programs"]["object"]="ChangedView"
        self.assertEqual(self.save(changed,1),(2,True))
        self.assertEqual(load_profile(self.store,self.package),(2,changed))
        self.assertEqual(restore_profile(self.store,1,expected_revision=2,forbidden_root=self.package),(3,True))
        self.assertEqual(load_profile(self.store,self.package),(3,mapping()))
        self.assertEqual(restore_profile(self.store,1,expected_revision=3,forbidden_root=self.package),(3,False))
    def test_invalid_maps_and_duplicate_json_keys(self):
        for mutate in (lambda m:m["programs"].update(password="fake"),
                       lambda m:m["utilities"]["columns"].pop("record_id"),
                       lambda m:m["utilities"].update(database=m["programs"]["database"]),
                       lambda m:m["programs"].update(database="Example\x7f")):
            m=mapping();mutate(m)
            with self.assertRaises(ValueError):self.save(m)
        self.assertFalse(self.store.exists())
        p=self.root/"map.json"
        p.write_text(json.dumps(mapping()).replace('"database": "ExamplePrograms"','"database": "ExamplePrograms", "database":"Other"',1))
        with self.assertRaises(ValueError):read_mapping(p,self.package)
    def test_conflict_and_invalid_revision(self):
        self.save();changed=mapping();changed["programs"]["object"]="OtherView"
        for revision in (0,2,True,-1):
            with self.assertRaises(ValueError):self.save(changed,revision)
        self.assertEqual(load_profile(self.store,self.package),(1,mapping()))
        with self.assertRaises(ValueError):restore_profile(self.store,2,expected_revision=1,forbidden_root=self.package)
    def test_concurrent_compare_and_swap(self):
        self.save();barrier=Barrier(2);results=[]
        def update(name):
            m=mapping();m["programs"]["object"]=name;barrier.wait()
            try:results.append(self.save(m,1))
            except ValueError:results.append("conflict")
        threads=[Thread(target=update,args=(name,)) for name in ("FirstView","SecondView")]
        for t in threads:t.start()
        for t in threads:t.join(5)
        self.assertCountEqual(results,[(2,True),"conflict"])
        self.assertEqual(load_profile(self.store,self.package)[0],2)
    def test_corruption_and_unrelated_database_fail_closed(self):
        self.save()
        with sqlite3.connect(self.store) as db:
            db.execute("UPDATE profile_revision SET sha256=?",("a"*64,))
        self.assertEqual(profile_status(self.store,self.package,{})["status"],"BLOCKED")
        with self.assertRaises(ValueError):self.save(expected=1)
        self.store.unlink()
        with sqlite3.connect(self.store) as db:db.execute("CREATE TABLE unrelated(v)")
        if os.name=="posix":self.store.chmod(0o600)
        with self.assertRaises(ValueError):self.save()
        with sqlite3.connect(self.store) as db:self.assertEqual(db.execute("SELECT name FROM sqlite_schema").fetchall(),[("unrelated",)])
    def test_path_and_permissions(self):
        with self.assertRaises(ValueError):
            save_profile(self.package/"mapping.sqlite",mapping(),expected_revision=0,forbidden_root=self.package)
        self.save()
        if os.name=="posix":
            self.assertEqual(self.store.stat().st_mode & 0o777,0o600)
            self.store.chmod(0o644)
            self.assertEqual(profile_status(self.store,self.package,{})["status"],"BLOCKED")
            self.store.chmod(0o600)
            alias=self.root/"alias.sqlite";alias.symlink_to(self.store)
            with self.assertRaises(ValueError):load_profile(alias,self.package)
        repo=self.root/"repo";repo.mkdir();(repo/".git").mkdir()
        with self.assertRaises(ValueError):save_profile(repo/"profile.sqlite",mapping(),expected_revision=0,forbidden_root=self.package)
    def test_redacted_independent_status(self):
        self.save()
        result=profile_status(self.store,self.package,{"DASHSPEC_PROGRAMS_ODBC":"fake-sensitive-configuration"})
        self.assertEqual(result["revision"],1)
        self.assertTrue(result["sources"]["programs"]["odbc_configured"])
        self.assertFalse(result["sources"]["utilities"]["odbc_configured"])
        self.assertEqual(result["sql_access"],"NOT RUN")
        self.assertFalse(result["production_ready"])
        raw=json.dumps(result)
        for secret in ("ExamplePrograms","ApprovedProgramView","fake-sensitive-configuration","EventId"):self.assertNotIn(secret,raw)
