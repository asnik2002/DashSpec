import unittest
from datetime import date
from dashspec.enterprise_sql import SqlServerReadAdapter

class Cursor:
 def __init__(self): self.calls=[]
 def execute(self,*args): self.calls.append(args)
 def fetchone(self): return ("DashSpec_Test_X",)
 def fetchall(self): return [(date(2026,12,1),7,20,4,3,2),(date(2026,12,2),9,10,2,2,2)]
 def close(self): pass
class Connection:
 def __init__(self): self.cur=Cursor()
 def cursor(self): return self.cur
 def close(self): pass
class Tests(unittest.TestCase):
 def test_user(self):
  c=Connection();a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
  r=a.dimension_page(dimension="users",start=date(2026,12,1),end=date(2026,12,3),user_id=7,limit=1)
  self.assertEqual(r['items'][0]['user_id'],7)
  self.assertTrue(r['has_more'])
  self.assertIn('FROM bigdata.daily_user',c.cur.calls[-1][0]);self.assertEqual(c.cur.calls[-1][1:],(date(2026,12,1),date(2026,12,3),7,0,2))
 def test_device(self):
  c=Connection();a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
  a.dimension_page(dimension="computers",start=date(2026,12,1),end=date(2026,12,2))
  self.assertIn('FROM bigdata.daily_device',c.cur.calls[-1][0])
 def test_reject_wrong_dimension_and_cross_filter(self):
  a=SqlServerReadAdapter(Connection,approved_test_database="DashSpec_Test_X")
  for kw in ({'dimension':'unknown'},{'dimension':'programs','user_id':1},{'dimension':'users','device_id':1},{'dimension':'computers','product_id':1}):
   with self.assertRaises(ValueError): a.dimension_page(start=date(2026,12,1),end=date(2026,12,2),**kw)
 def test_original_daily_contract(self):
  a=SqlServerReadAdapter(Connection,approved_test_database="DashSpec_Test_X")
  self.assertNotIn('dimension',a.daily_page(start=date(2026,12,1),end=date(2026,12,2)))
