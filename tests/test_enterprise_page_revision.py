"""Test-only SQL cursor simulations; no SQL execution or isolation proof."""
from datetime import date
import unittest
from dashspec.enterprise_sql import PageRevisionChanged, SqlServerReadAdapter

DAY=date(2026,12,1)
LATER=date(2026,12,2)
END=date(2026,12,3)
BASE=[(DAY,2,None),(LATER,4,None)]
ROW=(DAY,7,20,4,3,2)
OTHER=(DAY,8,10,3,2,2)

class Cursor:
    def __init__(self,before,after,rows):
        self.manifests=iter([before,after])
        self.rows=rows
        self.calls=[]
    def execute(self,*args): self.calls.append(args)
    def fetchone(self): return ("DashSpec_Test_X",)
    def fetchall(self):
        return next(self.manifests) if "FULL OUTER JOIN" in self.calls[-1][0] else self.rows
    def close(self): pass

class Conn:
    def __init__(self,cursor): self.cur=cursor
    def cursor(self): return self.cur
    def close(self): pass

class PageRevisionTests(unittest.TestCase):
    def page(self,before=BASE,after=None,rows=(ROW,OTHER),**kwargs):
        cur=Cursor(before,before if after is None else after,rows)
        adapter=SqlServerReadAdapter(lambda:Conn(cur),approved_test_database="DashSpec_Test_X")
        args=dict(dimension="programs",start=DAY,end=END,limit=1)|kwargs
        return adapter.dimension_page(**args)

    def test_stable_pages_and_backward_navigation(self):
        first=self.page()
        token=first["page_revision"]
        second=self.page(rows=(OTHER,),offset=1,page_revision=token)
        self.assertEqual(second["page_revision"],token)
        self.assertEqual(second["items"][0]["product_id"],8)
        self.assertEqual(self.page(page_revision=token),first)

    def test_off_page_revision_or_dirty_transition_rejects_continuation(self):
        token=self.page()["page_revision"]
        for changed in ([(DAY,2,None),(LATER,5,None)],[(DAY,2,None),(LATER,4,4)],[(DAY,2,None)]):
            with self.subTest(changed=changed),self.assertRaises(PageRevisionChanged):
                self.page(before=changed,offset=1,page_revision=token)

    def test_generation_change_during_read_rejects_even_empty_result(self):
        with self.assertRaises(PageRevisionChanged):
            self.page(after=[(DAY,3,None),(LATER,4,None)],rows=())
        with self.assertRaises(PageRevisionChanged):
            self.page(after=[(DAY,2,None),(LATER,4,4)])

    def test_dirty_missing_or_stale_generation_row_rejected(self):
        for manifest in ([(DAY,2,2)],[(LATER,4,None)],[(DAY,3,None)]):
            with self.subTest(manifest=manifest),self.assertRaises(PageRevisionChanged):
                self.page(before=manifest,rows=(ROW,))

    def test_revision_binds_dimension_filter_range_and_page_size(self):
        token=self.page()["page_revision"]
        for kwargs in (dict(dimension="users"),dict(user_id=1),dict(limit=2),dict(end=LATER)):
            # Date range variant needs a valid bounded generation manifest.
            manifest=[(DAY,2,None)] if "end" in kwargs else BASE
            with self.subTest(kwargs=kwargs),self.assertRaises(PageRevisionChanged):
                self.page(before=manifest,page_revision=token,**kwargs)

    def test_bad_or_absent_continuation_token_rejected(self):
        for value in (None,"a","A"*64,123):
            with self.subTest(value=value),self.assertRaises(ValueError):
                self.page(offset=1,page_revision=value)

    def test_corrupt_manifest_rejected(self):
        for manifest in ([(DAY,2,None),(DAY,2,None)],[(DAY,None,2)],[(DAY,2,3)],[(END,2,None)]):
            with self.subTest(manifest=manifest),self.assertRaises(RuntimeError):
                self.page(before=manifest,rows=())

    def test_cross_dimension_same_window_guard(self):
        first=self.page(user_id=7)
        with self.assertRaises(PageRevisionChanged):
            self.page(user_id=7,page_revision=first["page_revision"],after=[(DAY,2,None),(LATER,5,None)])

class CatalogRevisionTests(unittest.TestCase):
    def catalog(self,before=BASE,after=None,rows=((7,DAY,2),(8,LATER,4)),**kwargs):
        cur=Cursor(before,before if after is None else after,rows)
        adapter=SqlServerReadAdapter(lambda:Conn(cur),approved_test_database="DashSpec_Test_X")
        args=dict(dimension="programs",start=DAY,end=END,limit=1)|kwargs
        return adapter.catalog_page(**args),cur

    def test_stable_catalog_continuation_and_clean_day_sql(self):
        first,cur=self.catalog()
        self.assertTrue(first["has_more"])
        query,*params=cur.calls[-2]
        self.assertIn("NOT EXISTS (SELECT 1 FROM bigdata.dirty_day",query)
        self.assertIn("EXISTS (SELECT 1 FROM bigdata.day_generation",query)
        self.assertEqual(params,[DAY,END,0,2])
        token=first["page_revision"]
        following,_=self.catalog(rows=((8,LATER,4),),offset=1,page_revision=token)
        self.assertEqual(following["items"],[{"id":8}])
        self.assertEqual(following["page_revision"],token)
        self.assertFalse(following["has_more"])

    def test_off_page_change_and_dirty_transition_reject(self):
        first,_=self.catalog()
        for changed in ([(DAY,2,None),(LATER,5,None)],[(DAY,2,None),(LATER,4,4)],[(DAY,2,None)]):
            with self.subTest(changed=changed),self.assertRaises(PageRevisionChanged):
                self.catalog(before=changed,offset=1,page_revision=first["page_revision"])

    def test_changed_manifest_during_read_even_empty(self):
        with self.assertRaises(PageRevisionChanged):
            self.catalog(after=[(DAY,3,None),(LATER,4,None)],rows=())

    def test_invalid_token_and_scope_reuse(self):
        token,_=self.catalog()
        for kw in (dict(offset=1),dict(page_revision="bad"),dict(dimension="users",page_revision=token["page_revision"]),dict(limit=2,page_revision=token["page_revision"])):
            with self.subTest(kw=kw),self.assertRaises((ValueError,PageRevisionChanged)):
                self.catalog(**kw)
        daily=PageRevisionTests().page()["page_revision"]
        with self.assertRaises(PageRevisionChanged):
            self.catalog(page_revision=daily)

    def test_no_clean_days_do_not_invent_identities(self):
        result,_=self.catalog(before=[],rows=())
        self.assertEqual(result["items"],[])
        self.assertFalse(result["has_more"])
        for manifest in ([],[(DAY,2,2)]):
            with self.subTest(manifest=manifest),self.assertRaises(PageRevisionChanged):
                self.catalog(before=manifest,rows=((7,DAY,2),))

    def test_common_window_scope_across_catalogs_and_reports(self):
        first,_=self.catalog()
        token=first["window_revision"]
        self.assertNotEqual(token,first["page_revision"])
        for dimension in ("programs","users","computers"):
            result,_=self.catalog(dimension=dimension,limit=2,window_revision=token)
            self.assertEqual(result["window_revision"],token)
        daily=PageRevisionTests().page(user_id=7,limit=2,window_revision=token)
        self.assertEqual(daily["window_revision"],token)
        for changed in ([(DAY,2,None),(LATER,5,None)],[(DAY,2,None),(LATER,4,4)]):
            with self.assertRaises(PageRevisionChanged):
                self.catalog(before=changed,window_revision=token)
            with self.assertRaises(PageRevisionChanged):
                PageRevisionTests().page(before=changed,window_revision=token)

    def test_invalid_window_revision_and_cross_range(self):
        token=self.catalog()[0]["window_revision"]
        with self.assertRaises(PageRevisionChanged):
            self.catalog(before=[(DAY,2,None)],end=LATER,window_revision=token)
        for invalid in ("bad",123,"A"*64):
            with self.assertRaises(ValueError):
                self.catalog(window_revision=invalid)
            with self.assertRaises(ValueError):
                PageRevisionTests().page(window_revision=invalid)

    def test_catalog_witness_is_checked_per_identity_even_on_lookahead(self):
        # DAY remains clean so the old any-clean-day test would admit this page.
        for dimension in ("programs","users","computers"):
            for witness in ((8,LATER,4),(8,END,4),(8,DAY,1)):
                with self.subTest(dimension=dimension,witness=witness),self.assertRaises(PageRevisionChanged):
                    self.catalog(dimension=dimension,before=[(DAY,2,None),(LATER,4,4)],
                                 rows=((7,DAY,2),witness))

    def test_catalog_query_has_deterministic_witness_and_does_not_expose_it(self):
        for dimension,key in (("programs","product_id"),("users","user_id"),("computers","device_id")):
            result,cur=self.catalog(dimension=dimension,limit=2)
            query=cur.calls[-2][0]
            self.assertIn("MIN(f.slot_day) AS witness_day",query)
            self.assertIn("GROUP BY f."+key,query)
            self.assertIn("JOIN bigdata.day_generation g ON g.slot_day=o.witness_day",query)
            self.assertEqual(result["items"],[{"id":7},{"id":8}])

    def test_catalog_witness_rejects_malformed_types_and_absent_generation(self):
        for row in ((7,), (7,DAY,None),(7,DAY,True),(7,DAY,2**53),(7,"2026-12-01",2),(7,LATER,4)):
            with self.subTest(row=row),self.assertRaises(RuntimeError):
                self.catalog(before=[(DAY,2,None)],rows=(row,))
