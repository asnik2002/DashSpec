import unittest
from datetime import datetime, timezone
from dashspec.intervals import estimate_poll_presence
from dashspec.core import ContractError

class PollEstimateTests(unittest.TestCase):
    def row(self,minute,computer="PC",user="U",executable="acad.exe",cpu=0):
        return dict(data_mode="fixture",source_id="SRC-POLL",channel_id="POLL",event_time_utc=datetime(2026,12,26,8,minute,tzinfo=timezone.utc),
                    day_status="provisional",normalized=dict(user_name=user,computer_name=computer,executable_name=executable,cpu_percent=cpu))
    def test_merge_gap_parallel_device_and_cpu_zero(self):
        rows=[self.row(25),self.row(30),self.row(40),self.row(25,"VDI"),self.row(30,"VDI"),self.row(25)]
        e=estimate_poll_presence(rows)
        self.assertEqual((e["device_minutes"],e["user_minutes"],len(e["sessions"])),(25,15,3))
        self.assertEqual(e["sessions"][0]["start"].minute,20)
        self.assertTrue(e["sessions"][0]["preliminary"])
    def test_empty_unknown_and_invalid_source_time(self):
        self.assertIsNone(estimate_poll_presence([])["device_minutes"])
        with self.assertRaises(ContractError):estimate_poll_presence([self.row(26)])
        with self.assertRaises(ContractError):estimate_poll_presence([{**self.row(25),"channel_id":"GUARD"}])
