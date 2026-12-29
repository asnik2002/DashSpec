import unittest
from datetime import date
from dashspec.access import FixtureGrant, FixturePrincipal
from dashspec.enterprise_analytics import daily_page, health, FIELDS
from dashspec.core import ContractError

class EnterpriseAnalyticsTest(unittest.TestCase):
    def test_scope_and_page(self):
        p=FixturePrincipal("test",(FixtureGrant("read","A","D",frozenset(FIELDS)),))
        rows=[dict(data_mode="fixture",organization_id=o,department_id="D",slot_day="2026-12-01",product_id=i,observations=2,unique_users=1,peak_users=1,generation=1) for o,i in [("A",2),("B",3),("A",1)]]
        args=dict(organization="A",department="D",start=date(2026,12,1),end=date(2026,12,2),limit=1)
        r=daily_page(p,rows,**args)
        self.assertEqual(r["total"],2)
        self.assertEqual(r["items"][0]["product_id"],1)
        with self.assertRaises(ContractError):
            daily_page(p,rows,**dict(args,organization="B"))
        with self.assertRaises(ContractError):
            daily_page(p,rows,**dict(args,limit=1001))
        self.assertFalse(health()["production_enabled"])
