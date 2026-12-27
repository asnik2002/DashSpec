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
