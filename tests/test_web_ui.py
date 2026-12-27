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
            if p.suffix in (".html",".css",".mjs",".js"):
                content=p.read_text()
                if p.name=="app.mjs":
                    # Explicit user-clicked outbound navigation only, never a loaded asset.
                    navigation='a.href="https://github.com/asnik2002/AnalyticsDashboard_BI/blob/candidate/original-source-intake/AnalyticsDashboard_BI.html";a.target="_blank";a.rel="noopener noreferrer";'
                    self.assertIn(navigation,content)
                    content=content.replace(navigation,"",1)
                content=content.replace('http://www.w3.org/2000/svg','SVG_NAMESPACE') # namespace identifier, not a fetched asset
                if p.name=="forecast-export.mjs":
                    # Exact namespace and relationship identifiers in local OOXML,
                    # not an exemption for arbitrary URLs or a network API.
                    for literal in (
                        'const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";',
                        'const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";',
                        'const pkg="http://schemas.openxmlformats.org/package/2006/relationships";',
                        'xmlns="http://schemas.openxmlformats.org/package/2006/content-types"',
                    ):
                        self.assertIn(literal,content)
                        content=content.replace(literal,"",1)
                self.assertNotRegex(content,r"https?://|//cdn\.")

    def test_help_local_language_and_explicit_limits(self):
        html=(ROOT/"web/index.html").read_text(); app=(ROOT/"web/app.mjs").read_text()
        self.assertIn('id="helpContent"',html); self.assertIn('["Designer",',app); self.assertIn('["Конструктор",',app); self.assertNotIn("T14/T28 ·",app); self.assertIn("All data are synthetic",app); self.assertIn("renderHelp();",app)
