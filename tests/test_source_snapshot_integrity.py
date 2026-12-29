"""P0/P1 source admission and M10 temporal reconciliation, synthetic only."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import unittest
from test_next_stage import FIX, MAP, NOW
from test_mvp_integration import P, PROFILE, TARGET, ORG, DEPT, c05_rows
from dashspec.core import ContractError
from dashspec.source_adapters import normalize_poll, normalize_guardant_pages, normalize_flexlm_counts, flexlm_count_command
from dashspec.quality import resolve_scoped_revisions


class SourceSnapshotIntegrity(unittest.TestCase):
    def poll(self, row=None, **kwargs):
        return normalize_poll(FIX["poll"][0] if row is None else row,
            **(dict(timezone_name="Europe/Moscow",received_at=NOW,field_map=MAP,fixture=True)|kwargs))

    def guard(self,pages,**kwargs):
        return normalize_guardant_pages(pages,**(dict(observed_at=NOW,fixture=True)|kwargs))

    def flex(self,text=None,**kwargs):
        return normalize_flexlm_counts(FIX["flexlm"] if text is None else text,
            **(dict(exit_code=0,observed_at=NOW,feature="CAD_TEST",pool_ref="fixture-pool",fixture=True)|kwargs))

    def test_fixture_flags_and_readonly_capability_fail_closed(self):
        for flag in ("false", 1, None):
            with self.subTest(flag=flag):
                for call in (lambda:self.poll(fixture=flag),
                             lambda:self.guard([({"sessions":[]},0)],fixture=flag),
                             lambda:self.flex(fixture=flag),
                             lambda:flexlm_count_command("/fixture/lmutil","27000@fixture-host","CAD_TEST",15,count_only_supported=flag)):
                    with self.assertRaises(ContractError):call()
        self.assertEqual(self.poll(fixture=False)["data_mode"],"observed")
        self.assertEqual(self.flex(fixture=False)["data_mode"],"observed")

    def test_poll_future_or_invalid_receipt_and_mapping(self):
        for row,options in ((dict(FIX["poll"][0],t="2026-12-26T15:05:00"),{}),
                            (FIX["poll"][0],{"received_at":"2026-12-26"}),
                            (FIX["poll"][0],{"field_map":list(MAP)}),
                            (FIX["poll"][0],{"field_map":dict(MAP,cpu_percent=" ")}),
                            ([],{})):
            with self.subTest(row=row,options=options),self.assertRaises(ContractError):
                self.poll(row,**options)
        self.assertEqual(self.poll(dict(FIX["poll"][0],t="2026-12-26T15:00:00"))["event_time_utc"],"2026-12-26T12:00:00Z")

    def test_poll_nonexistent_aware_wall_time_and_two_valid_folds(self):
        berlin=ZoneInfo("Europe/Berlin")
        bad=datetime(2026,3,29,2,30,tzinfo=berlin)
        with self.assertRaises(ContractError):
            self.poll(dict(FIX["poll"][0],t=bad),timezone_name="Europe/Berlin")
        a=datetime(2026,10,25,2,30,tzinfo=berlin,fold=0)
        b=a.replace(fold=1)
        first=self.poll(dict(FIX["poll"][0],t=a),timezone_name="Europe/Berlin")
        second=self.poll(dict(FIX["poll"][0],t=b),timezone_name="Europe/Berlin")
        self.assertNotEqual(first["event_time_utc"],second["event_time_utc"])
        self.assertNotEqual(first["event_key"],second["event_key"])

    def test_guardant_page_envelope_and_empty_snapshot(self):
        valid=FIX["guardant_gcc"]
        for pages in (None, [()], [(valid,)], [(valid,1,2)], [(valid,1),({"sessions":[]},1)],
                      [({"sessions":[]},0),({"sessions":[]},0)], [(valid,True)]):
            with self.subTest(pages=pages),self.assertRaises(ContractError):self.guard(pages)
        self.assertEqual(self.guard([({"sessions":[]},0)]),[])

    def test_guardant_optional_entities_invalid_not_null(self):
        for field in ("host","user"):
            for value in (False,0,[], ""):
                g=deepcopy(FIX["guardant_gcc"])
                g["sessions"][0][field]=value
                with self.subTest(field=field,value=value),self.assertRaises(ContractError):self.guard([(g,1)])
        g=deepcopy(FIX["guardant_gcc"])
        g["sessions"][0]["host"]=None
        self.assertIsNone(self.guard([(g,1)])[0]["computer_name"])

    def test_guardant_scope_and_count_retained(self):
        first=deepcopy(FIX["guardant_gcc"]["sessions"][0])
        second=deepcopy(first)
        second["sessionId"]="fixture-second"
        rows=self.guard([({"sessions":[first]},2),({"sessions":[second]},2)])
        self.assertEqual(len({r["session_ref"] for r in rows}),2)
        self.assertTrue(all(r["unit"]=="session" and r["value"]==1 for r in rows))
        bad=deepcopy(first);bad["issueTime"]=int(NOW.timestamp())+1
        with self.assertRaises(ContractError):self.guard([({"sessions":[bad]},1)])

    def test_flex_rejects_partial_second_header_split_counts_and_huge_counts(self):
        text=FIX["flexlm"]
        for bad in (text+"\nUsers of CAD_TEST: incomplete",
                    text+"\nUsers of OTHER: incomplete",
                    text.replace("licenses issued;","licenses issued;\n"),
                    text.replace("12 licenses issued","9"*5000+" licenses issued"),
                    text.replace("12 licenses issued","2147483648 licenses issued")):
            with self.subTest(length=len(bad)),self.assertRaises(ContractError):self.flex(bad)
        self.assertEqual(self.flex(text.replace("12 licenses issued","00012 licenses issued"))["issued_count"],12)
        self.assertEqual(self.flex(text.replace("3 licenses in use","13 licenses in use"))["used_count"],13)

    def test_flex_control_character_path_rejected(self):
        with self.assertRaises(ContractError):
            flexlm_count_command("/fixture\x00/lmutil","27000@fixture-host","CAD_TEST",15,count_only_supported=True)


class RevisionInstantIntegrity(unittest.TestCase):
    def test_dst_fold_revisions_ordered_by_instant_and_conflicting_duplicate_rejected(self):
        zone=ZoneInfo("America/New_York")
        first=datetime(2026,11,1,1,30,tzinfo=zone,fold=0)
        second=first.replace(fold=1)
        observed=first-timedelta(minutes=10)
        target=dict(TARGET,freshness_at=observed)
        base=next(r for r in c05_rows() if r["channel_id"]=="GUARD")
        a=dict(base,revision=1,observed_at=observed,received_at=first,value=3)
        b=dict(a,revision=2,received_at=second,value=4)
        def reconcile(rows,as_of):
            return resolve_scoped_revisions(P,PROFILE,rows,as_of=as_of,target=target,organization=ORG,department=DEPT)
        # Reference is more than 5 minutes behind the received instant, but observed_at matches exactly.
        self.assertEqual(reconcile([a,b],first)["value"],3)
        self.assertEqual(reconcile([a,b],second)["value"],4)
        with self.assertRaises(ContractError):reconcile([a,dict(a,received_at=second)],second)
        # Equivalent UTC representation is an exact duplicate, not a conflicting revision.
        self.assertEqual(reconcile([a,dict(a,received_at=first.astimezone(timezone.utc))],second)["value"],3)


class PresenceMaturityIntegrity(unittest.TestCase):
    def test_unclosed_past_slots_cannot_appear_final(self):
        from test_incremental_poll_cache import poll,BASE
        from dashspec.intervals import estimate_poll_presence
        a=poll("fixture-a",BASE+timedelta(minutes=5),status="closed")
        for state in ("awaiting_close","incomplete","provisional","corrected"):
            b=poll("fixture-b",BASE+timedelta(minutes=10),status=state)
            result=estimate_poll_presence([b,a])
            self.assertEqual(result["device_minutes"],10)
            self.assertEqual(len(result["sessions"]),1)
            self.assertEqual(result["sessions"][0]["preliminary"],state!="corrected")
        with self.assertRaises(ContractError):estimate_poll_presence([dict(a,day_status=None)])
        with self.assertRaises(ContractError):estimate_poll_presence([dict(a,event_time_utc="0001-01-01T00:00:00Z")])
