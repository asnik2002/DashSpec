import copy
import json
from pathlib import Path
import unittest
from dashspec.pilot_metadata import compare_reviews

def snapshot():
    m=json.loads((Path(__file__).resolve().parents[1]/"deployment/pilot.example.json").read_text())
    sources={}
    for d,t in m.items():
        columns=[{"name":name,"sql_type":"bigint" if field=="record_id" else "datetime2" if field=="event_time" else "nvarchar",
                  "max_length_bytes":8 if field in ("record_id","event_time") else 128,"precision":0,"scale":0,"nullable":False}
                 for field,name in t["columns"].items()]
        sources[d]={"target":t,"columns":columns,"keys":[{"primary":True,"columns":[t["columns"]["record_id"]]}],
                    "mapping_review":{"structural_mapping_complete":False}} # never trust a saved flag
    return {"scope":"metadata_only","sources":sources}

class DriftTests(unittest.TestCase):
    def test_unchanged_recomputes_and_never_approves(self):
        a=snapshot();r=compare_reviews(a,a)
        self.assertEqual(r["status"],"REVIEW")
        self.assertEqual(r["sources"]["programs"]["status"],"UNCHANGED")
        self.assertTrue(r["sources"]["programs"]["mapping_complete"])
        self.assertFalse(r["production_ready"])
    def test_drift_of_type_nullable_and_key(self):
        a=snapshot();b=copy.deepcopy(a);b["sources"]["programs"]["columns"][0]["nullable"]=True
        b["sources"]["programs"]["keys"]=[]
        r=compare_reviews(a,b);x=r["sources"]["programs"]
        self.assertEqual((x["status"],x["changed_columns"],x["mapped_changes"],x["unique_keys_changed"]),("BLOCKED",1,1,True))
        self.assertEqual(r["sources"]["utilities"]["status"],"UNCHANGED")
        self.assertNotIn("EventId",json.dumps(r))
    def test_unmapped_new_column_requires_review(self):
        a=snapshot();b=copy.deepcopy(a)
        b["sources"]["utilities"]["columns"].append(dict(b["sources"]["utilities"]["columns"][0],name="PrivateExtra"))
        r=compare_reviews(a,b)
        self.assertEqual(r["sources"]["utilities"]["status"],"REVIEW")
        self.assertEqual(r["sources"]["utilities"]["added_columns"],1)
        self.assertNotIn("PrivateExtra",json.dumps(r))
    def test_missing_and_changed_target(self):
        a=snapshot();b=copy.deepcopy(a);b["sources"]["programs"].pop("columns");b["sources"]["programs"].pop("keys")
        self.assertEqual(compare_reviews(a,b)["status"],"NOT RUN")
        b["sources"]["programs"]["target"]["object"]="Different"
        self.assertEqual(compare_reviews(a,b)["status"],"BLOCKED")
    def test_bad_metadata_rejected(self):
        a=snapshot();b=copy.deepcopy(a);b["sources"]["programs"]["columns"].append(b["sources"]["programs"]["columns"][0])
        with self.assertRaises(ValueError):compare_reviews(a,b)
        b=copy.deepcopy(a);b["sources"]["programs"]["keys"][0]["columns"]=["Missing"]
        with self.assertRaises(ValueError):compare_reviews(a,b)
