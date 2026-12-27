"""P0 fixture regressions; no live worker, database or external data."""
from copy import deepcopy
from dataclasses import replace
from datetime import date, timedelta
import unittest
from test_ingest_quality import NOW, batch, poll, revision
from test_platform import acquire, make, seconds
from dashspec.batch import empty_fixture_state
from dashspec.core import ContractError, validate_number
from dashspec.jobs import checkpoint, finish, status_snapshot


class RecoveryGuards(unittest.TestCase):
    def setUp(self):
        q, _ = make()
        self.q, self.job = acquire(q)

    def page(self, job, key, cursor, progress, at=1, **kw):
        return checkpoint(job, **dict(dict(worker=job.worker, fence=job.fence,
            now=seconds(at), effect_key=key, cursor=cursor, progress=progress), **kw))

    def test_old_receipt_replay_after_newer_page_and_recovery(self):
        first = self.page(self.job, "fixture-1", "page1", .4)
        second = self.page(first, "fixture-2", "page2", .8, at=2)
        self.assertIs(self.page(second, "fixture-1", "page1", .4, at=3), second)
        q, nothing = acquire((second,), seconds(10))
        self.assertIsNone(nothing)
        _, recovered = acquire(q, seconds(15), worker="worker-b")
        self.assertIs(self.page(recovered, "fixture-1", "page1", .4, at=16), recovered)
        self.assertEqual((recovered.cursor, recovered.progress), ("page2", .8))
        self.assertNotIn("effects", status_snapshot(recovered))
        final = self.page(recovered, "fixture-3", "page3", 1, at=17)
        self.assertEqual(finish(final, worker="worker-b", fence=final.fence,
                                now=seconds(18)).status, "completed")

    def test_old_receipt_cannot_be_rebound_to_latest_cursor(self):
        first = self.page(self.job, "fixture-1", "page1", .4)
        second = self.page(first, "fixture-2", "page2", .8, at=2)
        with self.assertRaises(ContractError):
            self.page(second, "fixture-1", "page2", .8, at=3)
        with self.assertRaises(ContractError):
            self.page(second, "fixture-3", "page1", .4, at=3)
        self.assertEqual(len(second.effects), 2)

    def test_claim_rejects_duplicate_id_and_logical_identity(self):
        for other in (self.job, replace(self.job, key="another"),
                      replace(self.job, job_id="another"), replace(self.job, data_mode="observed"),
                      replace(self.job, scope=("SRC-POLL", "GUARD")),
                      replace(self.job, scope=([], "POLL"))):
            with self.subTest(other=other), self.assertRaises(ContractError):
                acquire((self.job, other))

    def test_lease_fence_requires_integer_not_boolean_or_float(self):
        for fence in (True, 1.0, "1", 0):
            with self.subTest(fence=fence), self.assertRaises(ContractError):
                self.page(self.job, "fixture-1", "page1", .4, fence=fence)


class IngestGuards(unittest.TestCase):
    def test_explicit_transaction_flags(self):
        state = empty_fixture_state()
        for flags in ({"complete":"false"}, {"complete":1}, {"preview":"false"}, {"preview":0}):
            with self.subTest(flags=flags), self.assertRaises(ContractError):
                batch(state, 1, [poll(0)], **flags)
        self.assertEqual(state, empty_fixture_state())

    def test_duplicate_digest_cannot_hide_payload_conflict(self):
        row = poll(0)
        state, _ = batch(empty_fixture_state(), 1, [row])
        original = deepcopy(state)
        forged = deepcopy(row)
        forged["normalized"]["cpu_percent"] = "42.0000"
        with self.assertRaises(ContractError):
            batch(state, 2, [forged], before="token1", after="token2")
        with self.assertRaises(ContractError):
            batch(empty_fixture_state(), 1, [row, forged])
        with self.assertRaises(ContractError):
            batch(state, 2, [dict(row, key_kind="snapshot")], before="token1")
        self.assertEqual(state, original)
        later = dict(row, received_at_utc="2026-12-27T12:00:00Z", day_status="awaiting_close")
        updated, info = batch(state, 2, [later], before="token1", after="token2")
        self.assertEqual(info["evidence"][0]["revision"], 1)
        self.assertEqual(len(next(iter(updated["revisions"].values()))), 1)

    def test_nonserializable_and_overflow_rejected_as_contract_errors(self):
        state = empty_fixture_state()
        with self.assertRaises(ContractError):
            batch(state, 1, [dict(poll(0), bogus=float("nan"))])
        with self.assertRaises(ContractError):
            validate_number(10**1000)


class DayHistoryGuards(unittest.TestCase):
    def test_history_copies_on_replay_and_append(self):
        a = revision()
        replay = revision(a)
        replay[0]["coverage"] = 0
        b = revision(a, as_of=NOW+timedelta(minutes=1), evidence_ref="fixture-v2")
        b[0]["state"] = "incomplete"
        self.assertEqual((a[0]["coverage"], a[0]["state"]), (1, "closed"))

    def test_invalid_history_fails_closed(self):
        a = revision()
        for row in (dict(a[0], revision=2), dict(a[0], as_of=None),
                    dict(a[0], closed_at=None), dict(a[0], coverage=.5),
                    dict(a[0], evidence_ref=12), dict(a[0], state="corrected")):
            with self.subTest(row=row), self.assertRaises(ContractError):
                revision([row], as_of=NOW+timedelta(minutes=2))
        b = revision(a, as_of=NOW+timedelta(minutes=1), evidence_ref="fixture-v2")
        b[1]["as_of"] = b[0]["as_of"]
        with self.assertRaises(ContractError):
            revision(b, as_of=NOW+timedelta(minutes=2))

    def test_invalid_timezone_and_provisional_closure(self):
        with self.assertRaises(ContractError):
            revision(timezone_name="fixture-invalid-timezone")
        day = date(2026,12,26)
        a = revision(day=day)
        with self.assertRaises(ContractError):
            revision([dict(a[0], closed_at=NOW)], day=day)

if __name__ == "__main__":
    unittest.main()
