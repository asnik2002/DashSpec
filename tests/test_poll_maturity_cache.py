"""M10/M12 fixture maturity-only invalidation and as-of tests."""
from datetime import date,time,timedelta
import unittest
from test_incremental_poll_cache import BASE,D1,D2,D3,P0,P1,P2,poll,cache
from dashspec.core import ContractError

def mature_cache(**kw):
    return cache(**dict(dict(timezone_name="UTC",close_after=time(9)),**kw))

def decision(day,ref,verified=True,coverage=1,has_problem=False):
    return dict(day=day,evidence_ref=ref,verified=verified,coverage=coverage,has_problem=has_problem)

def window(day):
    return day+timedelta(minutes=5),day+timedelta(minutes=60)

class PollMaturityCacheTests(unittest.TestCase):
    def test_maturity_only_change_does_not_touch_unrelated_query(self):
        c=mature_cache()
        a=poll("fixture-a",BASE+timedelta(minutes=25))
        b=poll("fixture-b",D1+timedelta(minutes=25))
        c.publish([a,b],as_of=P0,maturity=[decision(BASE.date(),"fixture-proof-a",False,.5),
                                         decision(D1.date(),"fixture-proof-b")])
        prior=c.query(*window(BASE),as_of=P0)
        other=c.query(*window(D1),as_of=P0)
        self.assertFalse(prior["maturity_confirmed"])
        self.assertTrue(prior["estimate"]["sessions"][0]["preliminary"])
        self.assertTrue(other["maturity_confirmed"])
        self.assertEqual(c.calculations,2)
        self.assertEqual(c.publish([],as_of=P1,maturity=[decision(BASE.date(),"fixture-proof-closed")]),())
        after=c.query(*window(BASE),as_of=P1)
        self.assertTrue(after["maturity_confirmed"])
        self.assertFalse(after["estimate"]["sessions"][0]["preliminary"])
        self.assertEqual(after["estimate"]["device_minutes"],prior["estimate"]["device_minutes"])
        self.assertEqual(after["partition_lineage"],prior["partition_lineage"])
        self.assertNotEqual(after["maturity_lineage"],prior["maturity_lineage"])
        self.assertEqual(c.query(*window(D1),as_of=P1)["maturity_lineage"],other["maturity_lineage"])
        self.assertEqual(c.calculations,3)
        self.assertEqual(c.query(*window(BASE),as_of=P0),prior)

    def test_late_row_reopens_closed_day_and_reclose_requires_fresh_proof(self):
        c=mature_cache()
        a=poll("fixture-a",BASE+timedelta(minutes=25))
        proof=decision(BASE.date(),"fixture-verified-original")
        c.publish([a],as_of=P0,maturity=[proof])
        old=c.query(*window(BASE),as_of=P0)
        late=poll("fixture-b",BASE+timedelta(minutes=30),received=P1)
        with self.assertRaises(ContractError):
            c.publish([late],as_of=P1,maturity=[proof])
        self.assertEqual(c.query(*window(BASE),as_of=P0),old)
        self.assertEqual(c.publish([late],as_of=P1),(BASE.date(),))
        changed=c.query(*window(BASE),as_of=P1)
        self.assertEqual(changed["day_statuses"],("awaiting_close",))
        self.assertIsNone(changed["maturity_lineage"][0]["coverage"])
        self.assertTrue(changed["estimate"]["sessions"][0]["preliminary"])
        self.assertEqual(changed["estimate"]["device_minutes"],10)
        with self.assertRaises(ContractError):
            c.publish([],as_of=P2,maturity=[proof])
        c.publish([],as_of=P2,maturity=[decision(BASE.date(),"fixture-verified-late")])
        reclosed=c.query(*window(BASE),as_of=P2)
        self.assertEqual(reclosed["day_statuses"],("corrected",))
        self.assertTrue(reclosed["maturity_confirmed"])
        self.assertEqual(c.query(*window(BASE),as_of=P0),old)

    def test_midnight_endpoint_and_timezone_maturity(self):
        c=mature_cache(timezone_name="Europe/Moscow")
        # 21:00 UTC = next business day 00:00; preceding slot belongs
        # previous UTC day but depends on the next local source decision.
        boundary=BASE+timedelta(hours=21)
        c.publish([poll("fixture-midnight",boundary)],as_of=P0,
                  maturity=[decision(BASE.date(),"fixture-previous")])
        result=c.query(boundary-timedelta(minutes=10),boundary,as_of=P0)
        self.assertEqual([r["day"] for r in result["maturity_lineage"]],[BASE.date(),D1.date()])
        self.assertEqual(result["day_statuses"],("closed","unknown"))
        self.assertFalse(result["maturity_confirmed"])
        self.assertTrue(result["estimate"]["sessions"][0]["preliminary"])
        c.publish([],as_of=P1,maturity=[decision(D1.date(),"fixture-next")])
        self.assertTrue(c.query(boundary-timedelta(minutes=10),boundary,as_of=P1)["maturity_confirmed"])

    def test_current_day_never_closes_and_next_day_waits_without_new_evidence(self):
        current=P0.replace(hour=0,minute=0)
        c=mature_cache()
        c.publish([poll("fixture-today",current+timedelta(minutes=25))],as_of=P0,
                  maturity=[decision(current.date(),"fixture-today-proof")])
        old=c.query(*window(current),as_of=P0)
        self.assertEqual(old["day_statuses"],("provisional",))
        later=P0+timedelta(days=1)
        c.publish([],as_of=later)
        self.assertEqual(c.query(*window(current),as_of=later)["day_statuses"],("awaiting_close",))
        self.assertEqual(c.query(*window(current),as_of=P0),old)

    def test_empty_window_unknown_and_bad_policy_atomicity(self):
        for config in ({"timezone_name":"bad/fixture-zone","close_after":time(9)},
                       {"timezone_name":"UTC"},{"close_after":time(9)}):
            with self.subTest(config=config),self.assertRaises(ContractError):cache(**config)
        c=mature_cache()
        c.publish([],as_of=P0)
        empty=c.query(*window(BASE),as_of=P0)
        self.assertIsNone(empty["estimate"]["device_minutes"])
        self.assertEqual(empty["day_statuses"],("unknown",))
        good=poll("fixture-new",BASE+timedelta(minutes=25),received=P1)
        for bad in (decision(BASE.date(),"fixture-bad",coverage=2),
                    decision((P2+timedelta(days=1)).date(),"fixture-future"),
                    decision(BASE.date(),"fixture-invalidation:forged")):
            with self.subTest(bad=bad),self.assertRaises(ContractError):
                c.publish([good],as_of=P1,maturity=[bad])
        self.assertEqual(c.query(*window(BASE),as_of=P0),empty)
        with self.assertRaises(ContractError):c.query(*window(BASE),as_of=P1)
        c.publish([good],as_of=P1)
        self.assertEqual(c.query(*window(BASE),as_of=P1)["estimate"]["device_minutes"],5)
        self.assertFalse(c.query(*window(BASE),as_of=P1)["maturity_confirmed"])
        with self.assertRaises(ContractError): cache().publish([],as_of=P0,maturity=[decision(BASE.date(),"fixture-no-policy")])

    def test_closed_only_guard_never_silently_truncates_or_guesses(self):
        c=mature_cache(close_after=time(11))
        yesterday=P0.replace(hour=0,minute=0)-timedelta(days=1)
        r=poll("fixture-yesterday",yesterday+timedelta(minutes=25))
        c.publish([r],as_of=P0,maturity=[decision(yesterday.date(),"fixture-before-cutoff")])
        self.assertEqual(c.query(*window(yesterday),as_of=P0)["day_statuses"],("awaiting_close",))
        with self.assertRaises(ContractError):
            c.query(*window(yesterday),as_of=P0,require_closed=True)
        later=P0+timedelta(hours=2)
        c.publish([],as_of=later,maturity=[decision(yesterday.date(),"fixture-after-cutoff")])
        self.assertTrue(c.query(*window(yesterday),as_of=later,require_closed=True)["maturity_confirmed"])
        with self.assertRaises(ContractError):
            c.query(*window(yesterday),as_of=later,require_closed="false")
        with self.assertRaises(ContractError):
            c.query(yesterday+timedelta(minutes=5),yesterday+timedelta(days=1),as_of=later,require_closed=True)
        unconfigured=cache()
        unconfigured.publish([r],as_of=P0)
        with self.assertRaises(ContractError):
            unconfigured.query(*window(yesterday),as_of=P0,require_closed=True)

    def test_stable_relocation_invalidates_two_existing_business_decisions(self):
        c=mature_cache()
        old=poll("fixture-move",BASE+timedelta(minutes=25))
        c.publish([old],as_of=P0,maturity=[decision(BASE.date(),"fixture-a"),decision(D1.date(),"fixture-b")])
        new=poll("fixture-move",D1+timedelta(minutes=25),received=P1,revision=2)
        c.publish([new],as_of=P1)
        for day in (BASE,D1):
            self.assertEqual(c.query(*window(day),as_of=P1)["day_statuses"],("awaiting_close",))
        self.assertIsNone(c.query(*window(BASE),as_of=P1)["estimate"]["device_minutes"])
        self.assertEqual(c.query(*window(D1),as_of=P1)["estimate"]["device_minutes"],5)

    def test_explicit_pending_revision_cannot_restore_old_proof(self):
        c=mature_cache()
        proof=decision(BASE.date(),"fixture-original")
        c.publish([poll("fixture-a",BASE+timedelta(minutes=25))],as_of=P0,maturity=[proof])
        late=poll("fixture-b",BASE+timedelta(minutes=30),received=P1)
        c.publish([late],as_of=P1,maturity=[decision(BASE.date(),"fixture-pending",False,.5)])
        self.assertEqual(c.query(*window(BASE),as_of=P1)["day_statuses"],("awaiting_close",))
        with self.assertRaises(ContractError):
            c.publish([],as_of=P2,maturity=[proof])
        c.publish([],as_of=P2,maturity=[decision(BASE.date(),"fixture-new-proof")])
        self.assertTrue(c.query(*window(BASE),as_of=P2,require_closed=True)["maturity_confirmed"])
