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

    def test_health_checks_every_report_projection_and_fact_dependency(self):
        c=Connection()
        a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
        self.assertEqual(a.health()["sql_server"],"connected_test")
        queries=[q[0] for q in c.cur.calls]
        for table,fields in (
            ("daily_product",("observations","unique_users","peak_users","generation")),
            ("daily_user",("observations","unique_products","unique_devices","generation")),
            ("daily_device",("observations","unique_users","unique_products","generation")),
            ("poll_fact",("slot_end_utc","product_id","user_id","device_id")),
            ("dirty_day",("generation",)),("day_generation",("generation",))
        ):
            query=next(q for q in queries if q.endswith("bigdata."+table))
            self.assertTrue(all(field in query for field in fields))

    def test_health_fails_closed_when_required_projection_is_unavailable(self):
        for missing in ("poll_fact","dirty_day","daily_device"):
            c=Connection()
            execute=c.cur.execute
            def guarded(*args):
                if args[0].endswith("bigdata."+missing):
                    raise RuntimeError("synthetic denied column or missing object")
                execute(*args)
            c.cur.execute=guarded
            a=SqlServerReadAdapter(lambda:c,approved_test_database="DashSpec_Test_X")
            self.assertEqual(a.health(),{"sql_server":"unavailable","sources":"not_verified","production_enabled":False})
