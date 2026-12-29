import unittest
from datetime import date
from dashspec.enterprise_sql import SqlServerReadAdapter

class Cursor:
 def __init__(self): self.calls=[]; self.rows=[(date(2026,12,1),7,20,4,3,2),(date(2026,12,1),9,10,2,2,2)]
 def execute(self,*args): self.calls.append(args)
 def fetchone(self): return ("DashSpec_Test_X",)
 def fetchall(self):
  if "FULL OUTER JOIN" in self.calls[-1][0]: return [(date(2026,12,1),2,None)]+([(date(2026,12,2),2,None)] if self.calls[-1][2]>date(2026,12,2) else [])
  return self.rows
 def close(self): pass
class Connection:
 def __init__(self): self.cur=Cursor()
 def cursor(self): return self.cur
 def close(self): pass
class Tests(unittest.TestCase):
 def test_user(self):
  c=Connection();a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
  c.cur.rows[1]=(date(2026,12,2),7,10,2,2,2)
  r=a.dimension_page(dimension="users",start=date(2026,12,1),end=date(2026,12,3),user_id=7,limit=1)
  self.assertEqual(r['items'][0]['user_id'],7)
  self.assertTrue(r['has_more'])
  self.assertIn('FROM bigdata.daily_user',c.cur.calls[-2][0]);self.assertEqual(c.cur.calls[-2][1:],(date(2026,12,1),date(2026,12,3),7,0,2))
 def test_device(self):
  c=Connection();a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
  a.dimension_page(dimension="computers",start=date(2026,12,1),end=date(2026,12,2))
  self.assertIn('FROM bigdata.daily_device',c.cur.calls[-2][0])
 def test_reject_wrong_dimension_and_invalid_filter(self):
  a=SqlServerReadAdapter(Connection,approved_test_database="DashSpec_Test_X")
  for kw in ({"dimension":"unknown"},{"dimension":"programs","user_id":0},{"dimension":"users","device_id":True},{"dimension":"computers","product_id":2147483648}):
   with self.assertRaises(ValueError): a.dimension_page(start=date(2026,12,1),end=date(2026,12,2),**kw)
 def test_cross_filter_aggregates_bound_facts_before_counts(self):
  for dimension,filters in (("programs",{"user_id":1}),("users",{"device_id":2}),("computers",{"product_id":3})):
   c=Connection();a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
   r=a.dimension_page(dimension=dimension,start=date(2026,12,1),end=date(2026,12,2),limit=1,**filters)
   query,*params=c.cur.calls[-2]
   self.assertIn("FROM bigdata.poll_fact f WHERE",query)
   self.assertIn("NOT EXISTS (SELECT 1 FROM bigdata.dirty_day",query)
   self.assertIn("f."+next(iter(filters))+"=?",query)
   self.assertIn("COUNT_BIG(DISTINCT",query)
   self.assertEqual(params,[date(2026,12,1),date(2026,12,2),next(iter(filters.values())),0,2])
   self.assertEqual(r["dimension"],dimension)
 def test_multivalue_query_and_revision(self):
  c=Connection();a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
  args=dict(dimension="programs",start=date(2026,12,1),end=date(2026,12,2),limit=1)
  r=a.dimension_page(**args,product_id=[9,7,9],user_id=[1,2])
  query,*params=c.cur.calls[-2]
  self.assertIn("f.product_id IN (?,?)",query)
  self.assertIn("f.user_id IN (?,?)",query)
  self.assertEqual(params,[args["start"],args["end"],7,9,1,2,0,2])
  self.assertEqual(r["page_revision"],a.dimension_page(**args,product_id=[7,9],user_id=[2,1])["page_revision"])
  with self.assertRaises(RuntimeError): a.dimension_page(**args,product_id=[7,8])
  for value in ([],[0],[True],[1,"2"],list(range(1,102))):
   with self.assertRaises(ValueError): a.dimension_page(**args,product_id=value)
 def test_original_daily_contract(self):
  a=SqlServerReadAdapter(Connection,approved_test_database="DashSpec_Test_X")
  self.assertNotIn('dimension',a.daily_page(start=date(2026,12,1),end=date(2026,12,2)))
