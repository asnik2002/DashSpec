"""Validate offline fixture contracts. Browser smoke is separate optional tool."""
import json
import re
import unittest
from pathlib import Path
import jsonschema
ROOT=Path(__file__).resolve().parents[1]
class WebFixtureTests(unittest.TestCase):
    def test_all_metrics_match_c05(self):
        x=json.loads((ROOT/"web/fixture.json").read_text())
        schema=json.loads((ROOT/"contracts/contracts.schema.json").read_text())
        v=jsonschema.Draft202012Validator({"$defs":schema["$defs"],"$ref":"#/$defs/C-05"},format_checker=jsonschema.Draft202012Validator.FORMAT_CHECKER)
        self.assertEqual(x["data_mode"],"fixture")
        self.assertEqual(len(x["metrics"]),72)
        for r in x["metrics"]:
            v.validate(r)
            if r["period"]["from"][:10]==x["business_day"]: self.assertEqual(r["day_status"],"provisional")
    def test_catalog_matches_reference(self):
        source=(ROOT/"docs/VISUALIZATION_CATALOG.md").read_text()
        ids=re.findall(r"^\| (\d+) \| (.*?) \|",source,re.M)
        catalog=json.loads((ROOT/"web/catalog.json").read_text())
        self.assertEqual([(f"c{n}",label) for n,label in ids],[(x["id"],x["label"]) for x in catalog])
        self.assertTrue(all(x["acceptance"]=="NOT RUN" for x in catalog))
    def test_no_remote_asset(self):
        for p in (ROOT/"web").glob("*"):
            if p.suffix in (".html",".css",".mjs"):self.assertNotRegex(p.read_text(),r"https?://|//cdn\.")

    def test_help_local_language_and_explicit_limits(self):
        html=(ROOT/"web/index.html").read_text(); app=(ROOT/"web/app.mjs").read_text()
        self.assertIn('id="helpContent"',html); self.assertIn("T14/T28 · Designer",app); self.assertIn("T14/T28 · Конструктор",app); self.assertIn("All data are synthetic",app); self.assertIn("renderHelp();",app)
