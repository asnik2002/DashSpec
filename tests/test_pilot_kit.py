import importlib.util
import json
from pathlib import Path
import socket
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("kit_setup", Path(__file__).resolve().parents[1]/"deployment/setup.py")
kit = importlib.util.module_from_spec(spec); spec.loader.exec_module(kit)

def fixture(root):
    files = {}
    for name in kit.REQUIRED:
        dest = root/name; dest.parent.mkdir(parents=True, exist_ok=True)
        data = name.encode(); dest.write_bytes(data)
        files[name] = {"size": len(data), "sha256": kit.digest(data)}
    manifest = {"format":1, "profile":"candidate", "production_enabled":False, "source_tree":"a"*40, "files":files}
    (root/kit.MANIFEST).write_text(json.dumps(manifest))
    return manifest

class KitTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)/"source"; self.root.mkdir()
        self.manifest = fixture(self.root)
    def test_verify_install_and_no_overwrite(self):
        dest = self.root.parent/"installed"
        self.assertEqual(kit.verify(self.root), self.manifest)
        self.assertEqual(kit.install(self.root, dest), self.manifest)
        self.assertEqual(kit.verify(dest), self.manifest)
        with self.assertRaises(FileExistsError): kit.install(self.root, dest)
        self.assertEqual(kit.verify(dest), self.manifest)
    def test_tampering_refused(self):
        (self.root/"web/app.mjs").write_bytes(b"changed")
        with self.assertRaises(ValueError): kit.verify(self.root)
        dest=self.root.parent/"new"
        with self.assertRaises(ValueError): kit.install(self.root,dest)
        self.assertFalse(dest.exists())
    def test_unlisted_asset_refused(self):
        (self.root/"web/injected.mjs").write_text("bad")
        with self.assertRaises(ValueError): kit.verify(self.root)
    def test_unlisted_root_module_refused(self):
        (self.root/"dashspec").mkdir()
        with self.assertRaises(ValueError): kit.verify(self.root)
    def test_path_traversal_and_windows_reserved(self):
        for name in ("../escape","src/../x","/absolute","web/CON.js","web/a.js:stream","web/a\\b.js","web/aux.txt","web/a."):
            with self.subTest(name=name), self.assertRaises(ValueError): kit.safe_path(name)
    def test_manifest_cannot_enable_production(self):
        self.manifest["production_enabled"]=True
        (self.root/kit.MANIFEST).write_text(json.dumps(self.manifest))
        with self.assertRaises(ValueError): kit.verify(self.root)
    def test_occupied_port(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1",0)); s.listen()
            self.assertFalse(kit.local_port_available(s.getsockname()[1]))
    def test_preflight_requires_explicit_approval(self):
        with patch.object(kit,"ROOT",self.root), patch.object(kit,"emit") as emit:
            self.assertEqual(kit.main(["preflight","--mapping","nonexistent.json"]),2)
            self.assertEqual(emit.call_args.args[0]["stage"],"dba_approval_required")

    def test_sql_diagnose_requires_approval_before_connecting(self):
        with patch.object(kit,"ROOT",self.root), patch.object(kit,"emit") as emit:
            self.assertEqual(kit.main(["sql-diagnose","--source","programs","--database","ExamplePrograms"]),2)
            self.assertEqual(emit.call_args.args[0]["stage"],"approval")

    def test_saved_profile_workflow(self):
        import os
        private=self.root.parent/"mapping.json"
        source=Path(__file__).resolve().parents[1]/"deployment/pilot.example.json"
        private.write_bytes(source.read_bytes())
        store=self.root.parent/"profile.sqlite"
        with patch.object(kit,"ROOT",self.root),patch.object(kit,"emit") as emit,patch.dict(os.environ,{},clear=True):
            self.assertEqual(kit.main(["profile-save","--mapping",str(private),"--expected-revision","0","--profile-store",str(store)]),0)
            self.assertEqual(emit.call_args.args[0]["revision"],1)
            self.assertEqual(kit.main(["profile-save","--mapping",str(private),"--expected-revision","0","--profile-store",str(store)]),2)
            self.assertEqual(emit.call_args.args[0]["reason"],"revision_conflict")
            self.assertEqual(emit.call_args.args[0]["current_revision"],1)
            self.assertFalse(emit.call_args.args[0]["automatic_retry_allowed"])
            self.assertEqual(kit.main(["profile-status","--profile-store",str(store)]),0)
            self.assertEqual(emit.call_args.args[0]["revision"],1)
            self.assertEqual(kit.main(["profile-check","--profile-store",str(store)]),2)
            self.assertEqual(emit.call_args.args[0]["sql_access"],"NOT RUN")
            self.assertEqual(kit.main(["sql-wizard","--saved-profile","--profile-store",str(store)]),2)
            self.assertEqual(emit.call_args.args[0]["scope"],"metadata_only")
            self.assertEqual(kit.main(["preflight","--saved-profile","--profile-store",str(store)]),2)
            self.assertEqual(emit.call_args.args[0]["stage"],"dba_approval_required")
