"""M12 fixture numeric and event-boundary regression; no licensing inference."""
from datetime import datetime, timedelta, timezone
import unittest
from dashspec.metrics import utilization, denial_counts, license_window
from dashspec.core import ContractError

A=datetime(2026,12,25,tzinfo=timezone.utc)
B=A+timedelta(hours=1)
def interval(a=A,b=B,used=5,capacity=10):
    return dict(data_mode="fixture",start=a,end=b,used=used,capacity=capacity)
class MetricBounds(unittest.TestCase):
    def test_integral_large_and_subnormal_inputs(self):
        self.assertEqual(utilization([interval(used=1e308,capacity=1e308)])["value"],100)
        self.assertEqual(utilization([interval(b=A+timedelta(microseconds=1),used=5e-324,capacity=5e-324)])["value"],100)
        self.assertEqual(utilization([interval(used=0,capacity=1e308)])["value"],0)
        self.assertIsNone(utilization([interval(used=None,capacity=1e308)])["value"])
        with self.assertRaises(ContractError):
            utilization([interval(used=1e308,capacity=1e-308)])
        with self.assertRaises(ContractError):
            utilization([interval(used=1e-308,capacity=1e308)])
    def test_denial_identity_conflict_even_outside_window(self):
        args=dict(pool_key="fixture-pool",source="SRC-SESS",channel="SESS-FLEX",start=A,end=B,coverage_complete=True)
        event=dict(data_mode="fixture",pool_key="fixture-pool",source="SRC-SESS",channel="SESS-FLEX",
                   event_type="denial",event_id="fixture-denial",event_at=A,reason=None)
        with self.assertRaises(ContractError):
            denial_counts([event,dict(event,event_at=B)],**args)
        other=dict(event,event_id="fixture-other",event_at=B)
        self.assertEqual(denial_counts([event,event,other],**args)["confirmed_total"],1)
        with self.assertRaises(ContractError):
            denial_counts([],**dict(args,pool_key=" "))
        with self.assertRaises(ContractError):
            license_window([],pool_key=1,source="SRC-SESS",channel="SESS-FLEX",start=A,end=B,unit="concurrent_seat")
