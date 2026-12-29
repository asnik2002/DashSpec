"""Loopback transport with a synthetic adapter; no SQL or real ACL claims."""
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from threading import Thread
from dashspec.enterprise_http import make_handler
from dashspec.enterprise_sql import PageRevisionChanged

class FixtureAdapter:
    def __init__(self):
        self.calls=[]
    def dimension_page(self, **kwargs):
        self.calls.append(kwargs)
        return {"data_mode":"test_database","items":[]}
    catalog_page=dimension_page

class EnterpriseBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.adapter=FixtureAdapter()
        self.credential="fixture-test-bearer"
        self.server=ThreadingHTTPServer(("127.0.0.1",0),make_handler(self.adapter,test_token=self.credential))
        self.thread=Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
        self.addCleanup(self.close_server)
        self.url="/api/v1/enterprise/daily?start=2026-12-01&end=2026-12-02&offset=0&limit=10"

    def close_server(self):
        self.server.shutdown()
        self.thread.join(3)
        self.server.server_close()

    def request(self,path,*,auth=None,extra=()):
        c=HTTPConnection("127.0.0.1",self.server.server_port,timeout=3)
        try:
            c.putrequest("GET",path)
            if auth is not None: c.putheader("Authorization",auth)
            for key,value in extra: c.putheader(key,value)
            c.endheaders()
            response=c.getresponse()
            response.read()
            return response.status
        finally: c.close()

    def test_auth_and_host_ambiguity_never_read(self):
        good="Bearer "+self.credential
        for auth,extra in ((None,()),("Bearer bad",()),(good,(("Authorization","Bearer bad"),)),(good,(("Host","example.invalid"),))):
            with self.subTest(auth=auth,extra=extra):
                self.assertEqual(self.request(self.url,auth=auth,extra=extra),403)
        self.assertEqual(self.adapter.calls,[])

    def test_blank_or_duplicate_filters_never_broaden(self):
        good="Bearer "+self.credential
        for suffix in ("&user_id=","&unknown=","&dimension=","&user_id=1&user_id=","&dimension=&dimension=users","&device_id=%FF"):
            with self.subTest(suffix=suffix):
                self.assertEqual(self.request(self.url+suffix,auth=good),400)
        self.assertEqual(self.adapter.calls,[])

    def test_valid_filter_reaches_adapter_once(self):
        self.assertEqual(self.request(self.url+"&dimension=computers&user_id=7",auth="Bearer "+self.credential),200)
        self.assertEqual(len(self.adapter.calls),1)
        self.assertEqual(self.adapter.calls[0]["user_id"],7)
        self.assertEqual(self.adapter.calls[0]["dimension"],"computers")

    def test_multivalue_filters_and_negative_inputs(self):
        auth="Bearer "+self.credential
        self.assertEqual(self.request(self.url+"&product_id=9%2C7%2C9&user_id=2",auth=auth),200)
        self.assertEqual(self.adapter.calls[-1]["product_id"],[7,9])
        self.assertEqual(self.adapter.calls[-1]["user_id"],2)
        for raw in ("1,,2","0,1","1%20OR%201","1,-2","1,2147483648",",".join(map(str,range(1,102)))):
            self.assertEqual(self.request(self.url+"&product_id="+raw,auth=auth),400)
        self.assertEqual(len(self.adapter.calls),1)
    def test_continuation_requires_well_formed_revision(self):
        good="Bearer "+self.credential
        url=self.url.replace("offset=0","offset=10")
        for suffix in ("","&page_revision=bad","&page_revision="+"a"*64+"&page_revision="+"b"*64):
            with self.subTest(suffix=suffix):
                self.assertEqual(self.request(url+suffix,auth=good),400)
        self.assertEqual(self.adapter.calls,[])
        self.assertEqual(self.request(url+"&page_revision="+"a"*64,auth=good),200)
        self.assertEqual(self.adapter.calls[0]["page_revision"],"a"*64)

    def test_generation_conflict_is_http_409(self):
        def changed(**kwargs): raise PageRevisionChanged("changed")
        self.adapter.dimension_page=changed
        self.assertEqual(self.request(self.url,auth="Bearer "+self.credential),409)

    def test_catalog_continuation_boundary_and_conflict(self):
        good="Bearer "+self.credential
        url=self.url.replace("/daily","/catalog").replace("offset=0","offset=10")
        for suffix in ("","&page_revision=bad","&page_revision="+"a"*64+"&page_revision="+"b"*64,"&page_revision="+"a"*64+"&product_id=1"):
            with self.subTest(suffix=suffix):
                self.assertEqual(self.request(url+suffix,auth=good),400)
        self.assertEqual(self.adapter.calls,[])
        valid=url+"&page_revision="+"a"*64
        self.assertEqual(self.request(valid,auth=good),200)
        self.assertEqual(self.adapter.calls[0]["page_revision"],"a"*64)
        def changed(**kwargs): raise PageRevisionChanged("changed")
        self.adapter.catalog_page=changed
        self.assertEqual(self.request(valid,auth=good),409)

    def test_common_window_boundary_for_daily_and_catalog(self):
        auth="Bearer "+self.credential
        token="c"*64
        for url in (self.url,self.url.replace("/daily","/catalog")):
            for suffix in ("&window_revision=bad","&window_revision=","&window_revision="+token+"&window_revision="+token):
                self.assertEqual(self.request(url+suffix,auth=auth),400)
        self.assertEqual(self.adapter.calls,[])
        for url in (self.url,self.url.replace("/daily","/catalog")):
            self.assertEqual(self.request(url+"&window_revision="+token,auth=auth),200)
            self.assertEqual(self.adapter.calls[-1]["window_revision"],token)
        def changed(**kwargs): raise PageRevisionChanged("changed")
        self.adapter.dimension_page=self.adapter.catalog_page=changed
        for url in (self.url,self.url.replace("/daily","/catalog")):
            self.assertEqual(self.request(url+"&window_revision="+token,auth=auth),409)

    def test_invalid_page_scope_rejected_before_adapter_for_both_routes(self):
        auth="Bearer "+self.credential
        for url in (self.url,self.url.replace("/daily","/catalog")):
            for old,new in (
                ("2026-12-01","20261201"), ("2026-12-01","2026-W49-2"),
                ("2026-12-01","2026-02-30"), ("2026-12-02","2026-12-01"),
                ("2026-12-02","2028-01-01"), ("offset=0","offset=-1"),
                ("offset=0","offset=00"), ("offset=0","offset=%2B0"),
                ("offset=0","offset=100001"), ("limit=10","limit=0"),
                ("limit=10","limit=1_0"), ("limit=10","limit=1001"),
                ("limit=10","limit=%2010"), ("limit=10","limit=%D9%A1"),
            ):
                with self.subTest(url=url,old=old,new=new):
                    self.assertEqual(self.request(url.replace(old,new),auth=auth),400)
            self.assertEqual(self.request(url+"&dimension=unknown",auth=auth),400)
        self.assertEqual(self.adapter.calls,[])
