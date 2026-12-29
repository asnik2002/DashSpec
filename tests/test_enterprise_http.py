import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from threading import Thread
from tempfile import TemporaryDirectory
from pathlib import Path
from dashspec.enterprise_http import make_handler

class EnterpriseHttpTest(unittest.TestCase):
    def test_same_origin(self):
        with TemporaryDirectory() as d:
            Path(d,"index.html").write_text("DashSpec",encoding="utf-8")
            with ThreadingHTTPServer(("127.0.0.1",0),make_handler(web_root=d)) as server:
                thread=Thread(target=server.serve_forever,daemon=True)
                thread.start()
                try:
                    for path,host,expected in [("/",None,200),("/api/v1/enterprise/health",None,200),("/../secret.json",None,404),("/missing.mjs",None,404),("/","evil.example",403)]:
                        c=HTTPConnection("127.0.0.1",server.server_port,timeout=3)
                        try:
                            c.request("GET",path,headers={"Host":host} if host else {})
                            r=c.getresponse()
                            self.assertEqual(r.status,expected)
                            r.read()
                        finally: c.close()
                finally:
                    server.shutdown()
                    thread.join(3)

    def test_local_profile_health_is_redacted_and_preserves_sql_boundary(self):
        import json
        from dashspec.pilot_profile import profile_status,save_profile
        from unittest.mock import patch
        m=json.loads((Path(__file__).resolve().parents[1]/"deployment/pilot.example.json").read_text())
        with TemporaryDirectory() as d:
            root=Path(d);package=root/"package";package.mkdir();store=root/"private.sqlite"
            def local_status():
                raw=profile_status(store,package,{"DASHSPEC_PROGRAMS_ODBC":"private-connection"})
                raw["private"]=m
                return raw
            with ThreadingHTTPServer(("127.0.0.1",0),make_handler(web_root=package,local_profile_status=local_status)) as server:
                thread=Thread(target=server.serve_forever,daemon=True);thread.start()
                def health():
                    c=HTTPConnection("127.0.0.1",server.server_port,timeout=3)
                    try:
                        c.request("GET","/api/v1/enterprise/health")
                        r=c.getresponse();self.assertEqual(r.status,200)
                        raw=r.read().decode()
                        for value in ("ExamplePrograms","private-connection","EventId","private.sqlite"):self.assertNotIn(value,raw)
                        return json.loads(raw)
                    finally:c.close()
                try:
                    self.assertEqual(health()["local_mapping"]["status"],"NOT RUN")
                    save_profile(store,m,expected_revision=0,forbidden_root=package)
                    result=health()
                    self.assertEqual(result["local_mapping"]["revision"],1)
                    self.assertEqual(result["sql_server"],"not_connected")
                    self.assertEqual(result["sources"],"not_verified")
                    self.assertFalse(result["production_enabled"])
                    self.assertTrue(result["local_mapping"]["sources"]["programs"]["odbc_configured"])
                    self.assertFalse(result["local_mapping"]["sources"]["utilities"]["odbc_configured"])
                finally:server.shutdown();thread.join(3)
