"""Build twice, unpack, install, launch, verify isolation, stop. No SQL access."""
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from build_pilot_kit import build, setup

def main():
    with tempfile.TemporaryDirectory(prefix="DashSpec ОПЭ ") as temp:
        base=Path(temp); a=base/"a.zip"; b=base/"b.zip"
        manifest=build(a); build(b)
        assert hashlib.sha256(a.read_bytes()).digest()==hashlib.sha256(b.read_bytes()).digest()
        source=base/"Комплект"; source.mkdir()
        with zipfile.ZipFile(a) as z:
            assert z.testzip() is None
            assert set(z.namelist())==set(manifest["files"])|{setup.MANIFEST}
            for name in z.namelist(): setup.safe_path(name)
            z.extractall(source)
        dest=base/"Установка"
        def action(root,*args,expected=0,env=None):
            p=subprocess.run([sys.executable,str(root/"setup.py"),*args],capture_output=True,text=True,timeout=30,env=env)
            assert p.returncode==expected, (args[0],p.returncode)
            return json.loads(p.stdout)
        assert action(source,"verify")["files"]==len(manifest["files"])
        action(source,"install","--target",str(dest))
        action(source,"install","--target",str(dest),expected=2)
        assert action(dest,"verify")["status"]=="PASS"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0)); port=sock.getsockname()[1]
        assert action(dest,"check","--port",str(port))["port_available"]
        env={**os.environ,"DASHSPEC_TEST_ODBC":"invalid-not-used","DASHSPEC_TEST_DATABASE":"invalid-not-used","DASHSPEC_TEST_TOKEN":"invalid-not-used"}
        p=subprocess.Popen([sys.executable,str(dest/"setup.py"),"run","--port",str(port)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env)
        try:
            url=f"http://127.0.0.1:{port}"
            opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
            for _ in range(100):
                try:
                    with opener.open(url+"/api/v1/enterprise/health",timeout=1) as r: health=json.load(r)
                    break
                except OSError:
                    if p.poll() is not None: raise RuntimeError("launcher ended")
                    time.sleep(.05)
            else: raise RuntimeError("local startup timeout")
            assert health=={"sql_server":"not_connected","sources":"not_verified","production_enabled":False}
            for path in ("/","/app.mjs","/style.css","/fixture.json","/catalog.json"):
                with opener.open(url+path,timeout=3) as r: assert r.status==200 and r.read()
            for path in ("/api/v1/enterprise/daily","/setup.py","/MANIFEST.json","/../docs/RELEASE_GATE.json"):
                try: opener.open(url+path,timeout=3)
                except urllib.error.HTTPError as e: assert e.code in (401,403,404)
                else: raise AssertionError(path)
        finally:
            p.terminate(); p.communicate(timeout=10)
        action(dest,"verify")
        clean={k:v for k,v in os.environ.items() if k not in ("DASHSPEC_PROGRAMS_ODBC","DASHSPEC_UTILITIES_ODBC")}
        result=action(dest,"preflight","--mapping",str(dest/"pilot.example.json"),"--approved",expected=2,env=clean)
        assert all(v["status"]=="NOT RUN" for v in result["sources"].values())
        print(json.dumps({"status":"PASS","files":len(manifest["files"]),"sha256":hashlib.sha256(a.read_bytes()).hexdigest(),"source_tree":manifest["source_tree"],"production_enabled":False}))

if __name__=="__main__":
    main()
