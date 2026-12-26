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
    def test_late_slot_bridges_gap_without_cross_device_or_user_merge(self):
        a,b=self.row(25),self.row(35)
        vdi=self.row(30,"VDI")
        other=self.row(30,user="U2")
        before=estimate_poll_presence([b,a,vdi,other])
        self.assertEqual((before["device_minutes"],before["user_minutes"],len(before["sessions"])),(20,20,4))
        bridge=self.row(30)
        after=estimate_poll_presence([b,bridge,a,vdi,other])
        self.assertEqual((after["device_minutes"],after["user_minutes"],len(after["sessions"])),(25,20,3))
        self.assertEqual(after,estimate_poll_presence([other,vdi,a,bridge,b]))
