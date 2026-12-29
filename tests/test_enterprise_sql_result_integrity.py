"""Synthetic cursor rows, no SQL Server execution."""
import unittest
from datetime import date
from dashspec.enterprise_sql import SqlServerReadAdapter
from test_enterprise_dimensions import Connection

DAY=date(2026,12,1)
END=date(2026,12,2)
VALID=(DAY,7,20,4,3,2)

class EnterpriseResultIntegrity(unittest.TestCase):
    def adapter(self,rows):
        c=Connection()
        c.cur.rows=rows
        return SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X"),c
    def daily(self,rows,**kwargs):
        a,c=self.adapter(rows)
        return a.dimension_page(dimension="programs",start=DAY,end=END,**kwargs),c
    def test_stale_aggregate_generation_is_excluded_in_sql(self):
        result,c=self.daily([VALID])
        self.assertEqual(result["items"][0]["generation"],2)
        self.assertIn("g.generation=p.generation",c.cur.calls[-2][0])
    def test_mixed_generation_and_duplicate_grain_rejected_including_lookahead(self):
        for rows in ([VALID,(DAY,8,10,3,2,3)],[VALID,VALID],[(DAY,8,10,3,2,2),VALID]):
            with self.subTest(rows=rows),self.assertRaises(RuntimeError):
                self.daily(rows,limit=1)
    def test_out_of_scope_dates_and_id_rejected(self):
        for row in ((END,7,20,4,3,2),(DAY,8,20,4,3,2)):
            with self.subTest(row=row),self.assertRaises(RuntimeError):
                self.daily([row],product_id=7)
    def test_invalid_counts_and_precision_fail_closed(self):
        for row in ((DAY,7,None,4,3,2),(DAY,7,20,21,3,2),(DAY,7,20,4,5,2),(DAY,7,20,4,3,0),(DAY,7,2**53,4,3,2),(DAY,7,True,1,1,2)):
            with self.subTest(row=row),self.assertRaises(RuntimeError):
                self.daily([row])
    def test_known_zero_and_empty_are_not_fabricated(self):
        a,_=self.daily([(DAY,7,0,0,0,2)])
        self.assertEqual(a["items"][0]["observations"],0)
        a,_=self.daily([])
        self.assertEqual(a["items"],[])
        self.assertFalse(a["has_more"])
    def test_catalog_validation(self):
        for rows in ([(7,DAY,2),(7,DAY,2)],[(8,DAY,2),(7,DAY,2)],[(0,DAY,2)],[(True,DAY,2)],[(7,8)],[(1,DAY,2),(2,DAY,2),(3,DAY,2)]):
            a,_=self.adapter(rows)
            with self.subTest(rows=rows),self.assertRaises(RuntimeError):
                a.catalog_page(dimension="users",start=DAY,end=END,limit=1)
        a,_=self.adapter([(7,DAY,2),(8,DAY,2)])
        result=a.catalog_page(dimension="users",start=DAY,end=END,limit=1)
        self.assertEqual(result["items"],[{"id":7}])
        self.assertTrue(result["has_more"])
    def test_bad_shape_and_overflow_page(self):
        for rows in ([(DAY,7,20,4,3)], [VALID,(DAY,8,20,4,3,2),(DAY,9,20,4,3,2)]):
            with self.subTest(rows=rows),self.assertRaises(RuntimeError):
                self.daily(rows,limit=1)

    def test_cross_filter_rejects_invalid_lookahead_for_every_dimension(self):
        for dimension,filters in (
            ("programs",{"user_id":1}),("users",{"device_id":1}),("computers",{"product_id":1})
        ):
            for bad in (VALID,(DAY,8,20,4,3,3),(END,8,20,4,3,2),(DAY,8,2**53,4,3,2)):
                a,_=self.adapter([VALID,bad])
                with self.subTest(dimension=dimension,bad=bad),self.assertRaises(RuntimeError):
                    a.dimension_page(dimension=dimension,start=DAY,end=END,limit=1,**filters)

    def test_cross_filter_validates_own_identity_and_preserves_paging(self):
        a,_=self.adapter([VALID,(DAY,8,10,3,2,2)])
        with self.assertRaises(RuntimeError):
            a.dimension_page(dimension="programs",start=DAY,end=END,limit=1,product_id=7,user_id=1)
        a,_=self.adapter([VALID,(DAY,8,10,3,2,2)])
        page=a.dimension_page(dimension="programs",start=DAY,end=END,limit=1,user_id=1)
        self.assertTrue(page["has_more"])
        self.assertEqual(page["items"][0]["product_id"],7)
