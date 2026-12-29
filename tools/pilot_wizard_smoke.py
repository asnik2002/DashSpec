"""Optional Chromium smoke test for the standalone profile wizard; no SQL/network."""
import argparse
import json
from pathlib import Path
import tempfile

def main():
    from playwright.sync_api import sync_playwright
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium",default=None,help="Installed Chromium executable (optional)")
    args=parser.parse_args()
    page_path=Path(__file__).resolve().parents[1]/"web"/"pilot-wizard.html"
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        b=p.chromium.launch(executable_path=args.chromium,headless=True)
        context=b.new_context(accept_downloads=True)
        page=context.new_page()
        errors=[];remote=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("request",lambda r:remote.append(r.url) if r.url.startswith(("http:","https:")) else None)
        page.goto(page_path.as_uri())
        # Each domain has inputs with a unique datalist.
        def inp(domain,key): return page.locator(f'input[list="{domain}-{key}"]')
        for domain,db in (("programs","ExamplePrograms"),("utilities","ExampleUtilities")):
            inp(domain,"database").fill(db);inp(domain,"schema").fill("dbo")
        # Validate distinct databases failure without any navigation.
        inp("utilities","database").fill("ExamplePrograms")
        page.locator("#save").click()
        assert "Проверьте" in page.locator("#status").inner_text()
        inp("utilities","database").fill("ExampleUtilities")
        with page.expect_download() as dl: page.locator("#save").click()
        output=json.loads(Path(dl.value.path()).read_text())
        assert output["programs"]["object"] is None
        assert output["utilities"]["database"]=="ExampleUtilities"
        review={"scope":"metadata_only","sources":{k:{"target":dict(v,object="ApprovedView"),
                   "mapping_review":{"fields":{"user":{"candidates":["UserName"]}}}} for k,v in output.items()}}
        file=Path(tmp)/"private.json";file.write_text(json.dumps(review))
        page.locator("#review").set_input_files(str(file))
        page.wait_for_function("document.getElementById('status').textContent.includes('Метаданные загружены')")
        assert inp("programs","object").input_value()=="ApprovedView"
        assert page.locator("#programs-user option").get_attribute("value")=="UserName"
        assert inp("programs","user").input_value()==""  # never auto-approve
        inp("programs","user").fill("UserName")
        with page.expect_download() as dl:page.locator("#save").click()
        output=json.loads(Path(dl.value.path()).read_text())
        assert output["programs"]["columns"]=={"user":"UserName"}
        page.locator("#clear").click()
        assert inp("programs","database").input_value()==""
        assert not errors and not remote,(errors,remote)
        b.close()
    print("PASS: standalone wizard import/manual selection/export/validation/clear; no HTTP requests.")

if __name__=="__main__":main()
