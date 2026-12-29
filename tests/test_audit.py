import json
from pathlib import Path
import tempfile
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from threading import Thread
from dashspec.audit import AuditJournal
from dashspec.enterprise_http import make_handler

class AuditTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.j=AuditJournal(Path(self.tmp.name)/"audit"); self.addCleanup(self.j.close)
    def test_fixed_fields_bounded(self):
        self.assertFalse(self.j.record("password=secret",origin="client"))
        self.assertTrue(self.j.record("navigation",origin="client"))
        data=json.loads(self.j.path.read_text())
        self.assertEqual(set(data),{"time_utc","session","event","result","origin","identity"})
        self.assertEqual(data["identity"],"unverified_local")
        small=AuditJournal(Path(self.tmp.name)/"small",max_bytes=256); self.addCleanup(small.close)
        self.assertTrue(small.record("server_start"))
        self.assertFalse(small.record("server_stop"))
        self.assertFalse(small.status()["healthy"])
        self.assertLessEqual(small.path.stat().st_size,256)
    def test_second_writer_refused(self):
        with self.assertRaises(FileExistsError): AuditJournal(self.j.directory)
        self.j.close()
        replacement=AuditJournal(self.j.directory); replacement.close()
    def test_transport(self):
        server=ThreadingHTTPServer(("127.0.0.1",0),make_handler(audit=self.j))
        t=Thread(target=server.serve_forever,daemon=True); t.start()
        try:
            def request(method,path,body=None,headers=None):
                c=HTTPConnection("127.0.0.1",server.server_port,timeout=3)
                try:
                    c.request(method,path,body,headers or {})
                    r=c.getresponse(); return r.status,r.read()
                finally:c.close()
            url="/api/v1/enterprise/audit"
            h={"Origin":f"http://127.0.0.1:{server.server_port}","Content-Type":"application/json"}
            self.assertEqual(request("POST",url,'{"event":"navigation"}',h)[0],200)
            self.assertEqual(request("POST",url,'{"event":"navigation","password":"sensitive"}',h)[0],400)
            self.assertEqual(request("POST",url,'{"event":"navigation"}',dict(h,Origin="http://example.invalid"))[0],403)
            self.assertEqual(request("GET","/api/v1/enterprise/daily?token=unique-secret")[0],403)
            status,body=request("GET",url+"/status")
            self.assertEqual(status,200); self.assertTrue(json.loads(body)["enabled"])
            text=self.j.path.read_text()
            self.assertNotIn("sensitive",text); self.assertNotIn("unique-secret",text)
            self.assertIn('"event":"report_read"',text)
        finally: server.shutdown();server.server_close();t.join()
