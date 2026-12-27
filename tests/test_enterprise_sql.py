import unittest
from datetime import date
from dashspec.enterprise_sql import SqlServerReadAdapter

class Cursor:
    def __init__(self): self.calls=[]
    def execute(self,*args): self.calls.append(args)
    def fetchone(self): return ("DashSpec_Test_X",)
    def fetchall(self):
        if "FULL OUTER JOIN" in self.calls[-1][0]: return [(date(2026,12,1),2,None)]
        return [(date(2026,12,1),1,20,4,3,2),(date(2026,12,1),2,10,2,2,2)]
    def close(self): pass
class Connection:
    def __init__(self): self.cur=Cursor()
    def cursor(self): return self.cur
    def close(self): pass
class EnterpriseSqlTest(unittest.TestCase):
    def test_page(self):
        c=Connection()
        a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
        r=a.daily_page(start=date(2026,12,1),end=date(2026,12,2),limit=1)
        self.assertTrue(r["has_more"])
        self.assertEqual(len(r["items"]),1)
        self.assertEqual(c.cur.calls[-2][1:],(date(2026,12,1),date(2026,12,2),0,2))
    def test_wrong_database(self):
        a=SqlServerReadAdapter(Connection,approved_test_database="DashSpec_Test_Y")
        self.assertEqual(a.health()["sql_server"],"unavailable")
