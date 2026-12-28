"""Build deterministic offline candidate ZIP from one committed Git tree."""
from __future__ import annotations
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("kit_setup", ROOT/"deployment/setup.py")
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)

def build(target, ref="HEAD"):
    tree = git("rev-parse", "--verify", ref+"^{tree}").decode().strip()
    paths = {}
    remap = {"deployment/setup.py": "setup.py", "deployment/INSTALL_RU.md": "INSTALL_RU.md",
             "deployment/pilot.example.json": "pilot.example.json"}
    for item in git("ls-tree", "-r", "-z", tree).split(b"\0"):
        if not item: continue
        meta, raw = item.split(b"\t", 1)
        mode, kind, oid = meta.decode().split()
        name = raw.decode()
        # Explicit fixed subset; never include .git, tests, real configs, SQL or credentials.
        if name in remap:
            destination = remap[name]
        elif name.startswith(("src/dashspec/", "web/", "contracts/", "docs/")) and setup.allowed(name):
            destination = name
        else: continue
        if mode not in ("100644", "100755") or kind != "blob":
            raise ValueError("nonregular input")
        if destination in paths:
            raise ValueError("duplicate destination")
        paths[destination] = git("cat-file", "blob", oid)
    if not setup.REQUIRED <= paths.keys() or len({k.casefold() for k in paths}) != len(paths):
        raise ValueError("invalid package contents")
    manifest = {"format": 1, "profile": "candidate", "production_enabled": False, "source_tree": tree,
                "files": {k: {"size":len(v), "sha256":setup.digest(v)} for k,v in sorted(paths.items())}}
    if any(len(v)>5*1024*1024 for v in paths.values()):
        raise ValueError("oversized file")
    paths[setup.MANIFEST] = (json.dumps(manifest, sort_keys=True, indent=2)+"\n").encode()
    target = Path(target)
    # Exclusive creation; do not overwrite previously delivered artifact.
    with zipfile.ZipFile(target, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data in sorted(paths.items()):
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            z.writestr(info, data, compresslevel=9)
    return manifest

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, required=True); p.add_argument("--ref", default="HEAD")
    a = p.parse_args()
    print(json.dumps({"status":"PASS", "source_tree":build(a.output, a.ref)["source_tree"], "production_enabled":False}))
