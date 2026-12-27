"""T04/T11/T15/T16/T29 fixture-only authorization and bounded comparison regressions."""
from dataclasses import replace
from datetime import timedelta
from hashlib import sha256
import json
import unittest
from test_mvp_integration import P, PROFILE, TARGET, NOW, ORG, DEPT, c05_rows
from test_ingest_quality import observation, profile, resolve, TARGET as DIRECT_TARGET
from test_ingest_quality import NOW as DIRECT_NOW
from dashspec.access import FixtureGrant, FixturePrincipal, authorized_rows, authorize_change
from dashspec.core import ContractError
from dashspec.quality import resolve_scoped_revisions
from dashspec.reports import snapshot_report, deliver_json

FIELDS=frozenset(("organization_id","department_id","data_mode","day_status","value","private_category"))
def grant(dept="a",fields=FIELDS,organization="fixture-org",action="export"):
    return FixtureGrant(action,organization,dept,fields)
def principal(*grants):
    return FixturePrincipal("fixture-user",tuple(grants))
def row(dept="a",**kw):
    return dict(dict(organization_id="fixture-org",department_id=dept,data_mode="fixture",
                day_status="provisional",value=0,private_category="fixture-X"),**kw)
def report(p,rows,**kw):
    return snapshot_report(p,rows,**dict(dict(fields=["value"],filters={"private_category":"fixture-X"},
        data_version="fixture-v1",metric_versions={"fixture-metric":"v1"},report_id="fixture-r"),**kw))

class ACLRegression(unittest.TestCase):
    def test_invalid_unused_grant_and_principal_rejected(self):
        for p in (replace(principal(grant()),principal=" "), replace(principal(grant()),grants=[grant()]),
                  principal(grant(),grant(dept="")),principal(grant(),grant(fields=["value"])),
                  principal(grant(),grant(organization=" ")),principal(grant(),"fixture-not-a-grant")):
            with self.subTest(p=p),self.assertRaises(ContractError):
                authorized_rows(p,[row()],action="export",fields=["value"])

    def test_missing_or_invalid_row_scope_not_inherited_by_org_wide_grant(self):
        p=principal(grant(None))
        for bad in (row(None),row(""),row(1),row(organization_id=True),
                    {k:v for k,v in row().items() if k!="department_id"}):
            with self.subTest(bad=bad),self.assertRaises(ContractError):
                authorized_rows(p,[bad],action="export",fields=["value"])
        self.assertEqual(authorized_rows(p,[row("a"),row("b")],action="export",fields=["value"]),[{"value":0},{"value":0}])

    def test_malformed_field_and_filter_are_controlled_errors(self):
        for fields,filters in (("value",{}),([[]],{}),(["value"],[]),(["value"],{1:2}),(["value","value"],{})):
            with self.subTest(fields=fields,filters=filters),self.assertRaises(ContractError):
                authorized_rows(principal(grant()),[row()],action="export",fields=fields,filters=filters)

    def test_config_change_scope_not_implicitly_widened(self):
        p=principal(grant(action="edit_priority"))
        self.assertTrue(authorize_change(p,action="edit_priority",organization="fixture-org",department="a"))
        for department in (None,"b","",False):
            with self.subTest(department=department),self.assertRaises(ContractError):
                authorize_change(p,action="edit_priority",organization="fixture-org",department=department)

class SnapshotRegression(unittest.TestCase):
    def test_filter_permission_revocation_denies_existing_snapshot(self):
        creator=principal(grant())
        data,digest=report(creator,[row()])
        result=json.loads(deliver_json(creator,data,digest))
        self.assertEqual(result["rows"],[{"value":0,"day_status":"provisional"}])
        self.assertNotIn("private_category",result["rows"][0])
        self.assertNotIn("filters",result)
        with self.assertRaises(ContractError):
            deliver_json(principal(grant(fields=FIELDS-{"private_category"})),data,digest)
        # No mixing grants by field, even inside the same department.
        with self.assertRaises(ContractError):
            deliver_json(principal(grant(fields=FIELDS-{"private_category"}),grant(fields=frozenset({"private_category"}))),data,digest)

    def test_empty_search_cannot_be_delivered_to_different_scope(self):
        data,digest=report(principal(grant()),[row(private_category="fixture-Y")])
        self.assertEqual(json.loads(deliver_json(principal(grant()),data,digest))["rows"],[])
        for p in (principal(grant("b")),principal(grant(fields=FIELDS-{"private_category"}))):
            with self.assertRaises(ContractError):
                deliver_json(p,data,digest)
        self.assertEqual(json.loads(deliver_json(principal(grant(None)),data,digest))["rows"],[])

    def test_empty_org_wide_search_requires_org_wide_recipient(self):
        data,digest=report(principal(grant(None)),[],filters={})
        with self.assertRaises(ContractError):
            deliver_json(principal(grant("a")),data,digest)
        scoped,digest=report(principal(grant(None)),[],filters={"department_id":"a"})
        self.assertEqual(json.loads(deliver_json(principal(grant("a")),scoped,digest))["rows"],[])
        with self.assertRaises(ContractError):
            report(principal(grant("a")),[],filters={"department_id":"b"})
        for invalid in (None,[],False):
            with self.assertRaises(ContractError):
                report(principal(grant(None)),[],filters={"department_id":invalid})

    def test_nonempty_org_wide_search_cannot_be_inferred_by_narrower_recipient(self):
        data,digest=report(principal(grant(None)),[row("a")])
        with self.assertRaises(ContractError):
            deliver_json(principal(grant("a")),data,digest)
        data,digest=report(principal(grant(None)),[row("a")],filters={"department_id":"a"})
        self.assertEqual(json.loads(deliver_json(principal(grant("a")),data,digest))["rows"],
                         [{"value":0,"day_status":"provisional"}])

    def test_legacy_missing_predicate_fails_closed_and_internal_metadata_hidden(self):
        p=principal(grant())
        data,_=report(p,[row()])
        snap=json.loads(data)
        del snap["rows"][0]["private_category"]
        bad=json.dumps(snap).encode()
        with self.assertRaises(ContractError):
            deliver_json(p,bad,sha256(bad).hexdigest())
        snap=json.loads(data)
        del snap["search_scopes"]
        bad=json.dumps(snap).encode()
        with self.assertRaises(ContractError):
            deliver_json(p,bad,sha256(bad).hexdigest())
        snap=json.loads(data)
        snap["internal_debug"]="fixture-hidden"
        good=json.dumps(snap).encode()
        result=json.loads(deliver_json(p,good,sha256(good).hexdigest()))
        self.assertNotIn("internal_debug",result)
        self.assertNotIn("search_scopes",result)

class ComparisonRegression(unittest.TestCase):
    def test_percentage_avoids_artificial_overflow(self):
        result=resolve(profile("compare"),[observation(0,1e308),observation(1,5e307)],
                       as_of=DIRECT_NOW,target=DIRECT_TARGET)
        self.assertAlmostEqual(result["deltas"][0]["relative_percent"],-50)
        with self.assertRaises(ContractError):
            resolve(profile("compare"),[observation(0,-1e308),observation(1,1e308)],
                    as_of=DIRECT_NOW,target=DIRECT_TARGET)
        with self.assertRaises(ContractError):
            resolve(profile("compare"),[observation(0,1e-300),observation(1,1e308)],
                    as_of=DIRECT_NOW,target=DIRECT_TARGET)

    def test_scope_and_late_revision_as_of_are_stable(self):
        rows=c05_rows()
        guard=next(r for r in rows if r["channel_id"]=="GUARD")
        late=guard|{"revision":guard["revision"]+1,"received_at":NOW+timedelta(minutes=2),
                    "value":42,"day_status":"corrected"}
        foreign=late|{"department_id":"fixture-foreign","value":999,"revision":999}
        def compare(as_of):
            return resolve_scoped_revisions(P,PROFILE,rows+[foreign,late,late],as_of=as_of,
                        target=TARGET,organization=ORG,department=DEPT)
        self.assertEqual(compare(NOW)["value"],guard["value"])
        self.assertEqual(compare(NOW+timedelta(minutes=3))["value"],42)
        self.assertEqual(compare(NOW)["value"],guard["value"])
