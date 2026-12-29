"""Offline DashSpec candidate installer/launcher. No production activation."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import socket
import sys

ROOT = Path(__file__).resolve().parent
MANIFEST = "MANIFEST.json"
REQUIRED = {"setup.py", "INSTALL_RU.md", "pilot.example.json", "web/index.html",
            "web/app.mjs", "web/cooperative-work.mjs", "web/activity-status.mjs", "web/compare-report.mjs", "web/help-index.mjs", "web/help-database.mjs", "src/dashspec/enterprise_http.py", "src/dashspec/pilot_preflight.py", "src/dashspec/pilot_diagnostics.py", "src/dashspec/pilot_wizard.py", "web/pilot-wizard.html", "web/lab-report.html", "web/lab-report-model.mjs", "web/lab-report-ui.mjs", "src/dashspec/lab_snapshot.py", "src/dashspec/lab_postgres.py", "src/dashspec/lab_sync.py", "src/dashspec/lab_license.py", "src/dashspec/pilot_profile.py", "src/dashspec/pilot_metadata.py", "src/dashspec/lab_compat.py", "src/dashspec/lab_quality.py", "src/dashspec/lab_batch.py",
            "contracts/modules.json", "docs/RELEASE_GATE.json"}

def safe_path(name):
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_.\-/]+", name):
        raise ValueError("unsafe path")
    p = PurePosixPath(name)
    if p.is_absolute() or str(p) != name or any(
        v in (".", "..") or v.endswith((".", " ")) or
        v.split(".")[0].upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
        for v in p.parts):
        raise ValueError("unsafe path")
    return p

def allowed(name):
    p = safe_path(name)
    if name in {"setup.py", "INSTALL_RU.md", "pilot.example.json", "docs/PILOT_READINESS_RU.md", "docs/SQL_CONNECTION_AI_RU.md", "docs/SQL_LAB_SNAPSHOT_RU_EN.md", "docs/RELEASE_GATE.json",
                "docs/technical/DS_01_Technical_Specification.doc","docs/technical/DS_02_Architecture_and_Security.doc",
                "docs/technical/DS_03_Operations_Manual.doc","docs/technical/DS_04_Test_Program_and_Methodology.doc"}:
        return True
    if len(p.parts) == 2 and p.parts[0] == "web":
        return p.suffix in {".html", ".mjs", ".js", ".css", ".json"} and ".test." not in p.name
    if len(p.parts) == 3 and p.parts[:2] == ("src", "dashspec"):
        return p.suffix == ".py"
    if p.parts[0] == "contracts":
        return p.suffix in {".json", ".md"}
    return False

def digest(data):
    return hashlib.sha256(data).hexdigest()

def checked_file(root, name):
    p = root
    for part in safe_path(name).parts:
        p = p / part
        if p.is_symlink() or getattr(p, "is_junction", lambda: False)():
            raise ValueError("link prohibited")
    if not p.is_file():
        raise ValueError("missing file")
    return p

def verify(root):
    root = Path(root)
    if root.is_symlink() or getattr(root, "is_junction", lambda: False)():
        raise ValueError("link prohibited")
    raw = checked_file(root, MANIFEST).read_bytes()
    if len(raw) > 1_000_000:
        raise ValueError("oversized manifest")
    manifest = json.loads(raw)
    if set(manifest) != {"format", "profile", "production_enabled", "source_tree", "files"} or (
        manifest["format"] != 1 or manifest["profile"] != "candidate" or manifest["production_enabled"] is not False or
        not isinstance(manifest["source_tree"], str) or not re.fullmatch("[0-9a-f]{40}", manifest["source_tree"])
    ):
        raise ValueError("invalid manifest")
    files = manifest["files"]
    if not isinstance(files, dict) or not REQUIRED <= set(files) or len(files) > 2000:
        raise ValueError("invalid file list")
    if len({k.casefold() for k in files}) != len(files):
        raise ValueError("case-colliding paths")
    for name, meta in files.items():
        if not allowed(name) or not isinstance(meta, dict) or set(meta) != {"size", "sha256"}:
            raise ValueError("invalid entry")
        if type(meta["size"]) is not int or not 0 <= meta["size"] <= 5*1024*1024 or not isinstance(meta["sha256"], str) or not re.fullmatch("[0-9a-f]{64}", meta["sha256"]):
            raise ValueError("invalid size")
        f = checked_file(root, name)
        if f.stat().st_size != meta["size"] or digest(f.read_bytes()) != meta["sha256"]:
            raise ValueError("integrity failure")
    # No unchecked code or other files may be served/imported from managed trees.
    for directory in ("src", "web", "contracts", "docs"):
        for p in (root/directory).rglob("*"):
            if p.is_symlink() or getattr(p, "is_junction", lambda: False)():
                raise ValueError("link prohibited")
            if not p.is_dir() and p.relative_to(root).as_posix() not in files:
                raise ValueError("unlisted managed file")
    # Imports from root are also an attack surface.
    for p in root.iterdir():
        if p.is_symlink() or getattr(p, "is_junction", lambda: False)():
            raise ValueError("link prohibited")
        if p.name not in files and p.name not in {MANIFEST, "src", "web", "contracts", "docs"}:
            raise ValueError("unlisted root entry")
    return manifest

def install(source, target):
    source, target = Path(source), Path(target)
    manifest = verify(source)
    # Explicitly create a NEW folder. Never replace or merge an existing installation.
    # The target's parent must already exist; do not create arbitrary parent trees.
    target.mkdir(exist_ok=False)
    try:
        for name, meta in manifest["files"].items():
            data = checked_file(source, name).read_bytes()
            if len(data) != meta["size"] or digest(data) != meta["sha256"]:
                raise ValueError("source changed during installation")
            dest = target / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open("xb") as out:
                out.write(data)
        with (target/MANIFEST).open("xb") as out:
            out.write((source/MANIFEST).read_bytes())
        verified = verify(target)
        if verified != manifest:
            raise ValueError("manifest changed during installation")
        return verified
    except Exception:
        # Remove no pre-existing data and no directories automatically. Partial folder
        # remains unverified and cannot run; operator can inspect or discard it.
        raise

def port_number(value):
    port = int(value)
    if not 1024 <= port <= 65535:
        raise argparse.ArgumentTypeError("port must be 1024..65535")
    return port

def local_port_available(port):
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False

def emit(data):
    print(json.dumps(data, ensure_ascii=True, sort_keys=True), flush=True)

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("verify")
    i = sub.add_parser("install"); i.add_argument("--target", type=Path, required=True)
    for label in ("check", "run"):
        p = sub.add_parser(label); p.add_argument("--port", type=port_number, default=8766)
        if label=="run": p.add_argument("--audit-dir", type=Path, default=None)
        p.add_argument("--profile-store", type=Path)
    p = sub.add_parser("preflight")
    mapping_source=p.add_mutually_exclusive_group(required=True)
    mapping_source.add_argument("--mapping", type=Path); mapping_source.add_argument("--saved-profile",action="store_true")
    p.add_argument("--profile-store",type=Path); p.add_argument("--approved", action="store_true")
    d = sub.add_parser("sql-diagnose")
    d.add_argument("--source", choices=("programs","utilities"), required=True)
    d.add_argument("--database", required=True)
    d.add_argument("--schema")
    d.add_argument("--object", dest="object_name")
    d.add_argument("--local-only",action="store_true")
    d.add_argument("--approved",action="store_true")
    d.add_argument("--metadata-out",type=Path)
    w = sub.add_parser("sql-wizard")
    w.add_argument("profile",type=Path,nargs="?"); w.add_argument("--saved-profile",action="store_true")
    w.add_argument("--profile-store",type=Path); w.add_argument("--approved",action="store_true"); w.add_argument("--private-out",type=Path)
    for action in ("profile-save","profile-status","profile-check","profile-restore"):
        p=sub.add_parser(action); p.add_argument("--profile-store",type=Path)
        if action=="profile-save":p.add_argument("--mapping",type=Path,required=True)
        if action in ("profile-save","profile-restore"):p.add_argument("--expected-revision",type=int,required=True)
        if action=="profile-restore":p.add_argument("--revision",type=int,required=True)
    drift=sub.add_parser("profile-drift");drift.add_argument("--before",type=Path,required=True);drift.add_argument("--after",type=Path,required=True)
    args = parser.parse_args(argv)
    if args.action=="sql-wizard" and bool(args.profile)==args.saved_profile:
        parser.error("choose a profile file or --saved-profile")
    if sys.version_info < (3, 12):
        emit({"status": "BLOCKED", "stage": "python_version"}); return 2
    try:
        manifest = verify(ROOT)
        common = {"profile": "candidate", "production_enabled": False, "source_tree": manifest["source_tree"]}
        if args.action == "verify":
            emit(dict(common, status="PASS", files=len(manifest["files"])))
        elif args.action == "install":
            install(ROOT, args.target)
            emit(dict(common, status="PASS", stage="new_installation"))
        elif args.action == "check":
            # No network or profile mutation. Keep source configuration separate from access.
            sys.dont_write_bytecode=True
            sys.path.insert(0,str(ROOT/"src"))
            from dashspec.pilot_profile import profile_status
            store=args.profile_store or ROOT.parent/(ROOT.name+"-profile.sqlite")
            saved=profile_status(store,ROOT)
            port_ok = local_port_available(args.port)
            emit(dict(common, status="PASS" if port_ok and saved["status"]!="BLOCKED" else "BLOCKED", port=args.port, port_available=port_ok,
                      python=".".join(map(str, sys.version_info[:3])), pyodbc_available=importlib.util.find_spec("pyodbc") is not None,
                      sql_sources="NOT RUN", gate="BLOCKED", saved_mapping=saved,
                      source_configuration={d:bool(os.environ.get("DASHSPEC_"+d.upper()+"_ODBC")) for d in ("programs","utilities")}))
            return 0 if port_ok and saved["status"]!="BLOCKED" else 2
        else:
            sys.dont_write_bytecode = True
            sys.path.insert(0, str(ROOT/"src"))
            if args.action == "run":
                # Explicit adapter=None: even an inherited DASHSPEC_TEST_ODBC
                # environment variable cannot activate SQL from this launcher.
                from dashspec.enterprise_http import serve
                from dashspec.audit import AuditJournal
                from dashspec.pilot_profile import profile_status
                store=args.profile_store or ROOT.parent/(ROOT.name+"-profile.sqlite")
                if not local_port_available(args.port):
                    emit(dict(common, status="BLOCKED", stage="port_in_use")); return 2
                audit_dir=args.audit_dir or ROOT.parent/(ROOT.name+"-audit")
                if audit_dir.resolve()==ROOT or ROOT in audit_dir.resolve().parents:
                    raise ValueError("audit directory must be outside verified package")
                audit=AuditJournal(audit_dir)
                emit(dict(common, status="STARTING", url=f"http://127.0.0.1:{args.port}", sql_sources="NOT RUN"))
                try:
                    serve(adapter=None, port=args.port, web_root=ROOT/"web", test_token=None,audit=audit,
                          local_profile_status=lambda:profile_status(store,ROOT))
                except KeyboardInterrupt:
                    emit(dict(common, status="STOPPED"))
                finally:
                    audit.close()
            elif args.action == "sql-diagnose":
                from dashspec.pilot_diagnostics import run_cli
                return run_cli(args,forbidden_root=ROOT,emit=emit)
            elif args.action == "sql-wizard":
                from dashspec.pilot_wizard import run_cli
                mapping=None
                if args.saved_profile:
                    from dashspec.pilot_profile import load_profile
                    _,mapping=load_profile(args.profile_store or ROOT.parent/(ROOT.name+"-profile.sqlite"),ROOT)
                return run_cli(args,forbidden_root=ROOT,emit=emit,profile_data=mapping)
            elif args.action=="profile-drift":
                from dashspec.pilot_metadata import read_review,compare_reviews
                result=compare_reviews(read_review(args.before,ROOT),read_review(args.after,ROOT))
                emit(result);return 0 if result["status"]=="REVIEW" else 2
            elif args.action.startswith("profile-"):
                from dashspec.pilot_profile import (save_profile,restore_profile,profile_status,read_mapping,load_profile,ProfileRevisionConflict)
                store=args.profile_store or ROOT.parent/(ROOT.name+"-profile.sqlite")
                if args.action in ("profile-save","profile-restore"):
                    try:
                        if args.action=="profile-save":
                            revision,changed=save_profile(store,read_mapping(args.mapping,ROOT),expected_revision=args.expected_revision,forbidden_root=ROOT)
                        else:
                            revision,changed=restore_profile(store,args.revision,expected_revision=args.expected_revision,forbidden_root=ROOT)
                    except ProfileRevisionConflict as error:
                        emit(dict(common,status="BLOCKED",stage=args.action,reason="revision_conflict",
                                  current_revision=error.current_revision,automatic_retry_allowed=False,
                                  next_step_ru="Сверить текущую версию с оператором; не перезаписывать автоматически.",sql_access="NOT RUN"));return 2
                    emit(dict(common,status="PASS",revision=revision,changed=changed,sql_access="NOT RUN"));return 0
                if args.action=="profile-status":
                    result=profile_status(store,ROOT);emit(result);return 2 if result["status"]=="BLOCKED" else 0
                # Check both ODBC profiles locally, without connecting to SQL.
                from dashspec.pilot_wizard import run
                revision,mapping=load_profile(store,ROOT)
                result,_=run(mapping,approved=False)
                result.update(revision=revision,sql_access="NOT RUN")
                emit(result);return 0 if result["status"]=="PASS" else 2
            else:
                if not args.approved:
                    emit(dict(common, status="BLOCKED", stage="dba_approval_required")); return 2
                from dashspec.pilot_preflight import preflight
                from dashspec.pilot_profile import load_profile,read_mapping
                if args.saved_profile:
                    _,mapping=load_profile(args.profile_store or ROOT.parent/(ROOT.name+"-profile.sqlite"),ROOT)
                else:
                    mapping=read_mapping(args.mapping,ROOT)
                result = preflight(mapping, os.environ)
                emit(result)
                return 0 if all(r["status"]=="PASS" for r in result["sources"].values()) else 2
        return 0
    except Exception:
        # Do not disclose paths, connection strings or database identifiers in diagnostics.
        emit({"status": "BLOCKED", "stage": args.action, "production_enabled": False})
        return 2

if __name__ == "__main__":
    sys.exit(main())
