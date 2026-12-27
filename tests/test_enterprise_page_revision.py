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
