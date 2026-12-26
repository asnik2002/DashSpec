"""Check tracked files or staged index without third-party dependencies."""
import argparse
import fnmatch
import subprocess
import sys
from pathlib import PurePosixPath

DENIED_DIRS = set("artifacts backups local-data logs exports node_modules .venv venv __pycache__ .pytest_cache .mypy_cache .ruff_cache bin obj dist build packages testresults test-results coverage .cache .vs".split())
DENIED_EXTS = set(".zip .rar .7z .tar .gz .bak .trn .mdf .ndf .ldf .db .sqlite .sqlite3 .dump .dmp .log .tmp .temp .exe .dll .msi .pdb .nupkg .gguf .safetensors .pem .pfx .key .p12 .pyc".split())
MAX_SIZE = 5 * 1024 * 1024

def git(*args):
    return subprocess.check_output(["git", *args])

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--staged", action="store_true", help="check index (including staged additions)")
    args = parser.parse_args()
    if args.staged:
        raw = git("ls-files", "--stage", "-z")
        entries = []
        for item in raw.split(b"\0"):
            if not item:
                continue
            meta, name = item.split(b"\t", 1)
            mode, sha, stage = meta.decode().split()
            if stage != "0":
                print("FAIL: unresolved merge conflict")
                return 1
            entries.append((name.decode("utf-8", "surrogateescape"), sha, mode))
    else:
        raw = git("ls-tree", "-r", "-z", "HEAD")
        entries = []
        for item in raw.split(b"\0"):
            if not item:
                continue
            meta, name = item.split(b"\t", 1)
            mode, kind, sha = meta.decode().split()
            entries.append((name.decode("utf-8", "surrogateescape"), sha, mode))
    failures = []
    for name, sha, mode in entries:
        path = PurePosixPath(name.lower())
        base = path.name
        if any(part in DENIED_DIRS for part in path.parts[:-1]) or path.suffix in DENIED_EXTS:
            failures.append(f"generated/binary/local file: {name}")
        elif (base == ".env" or base.startswith(".env.") or base.startswith("secrets.")) and base not in {".env.example", "secrets.example.json"}:
            failures.append(f"potential secret: {name}")
        elif fnmatch.fnmatch(base, "*.local.json"):
            failures.append(f"local config: {name}")
        if mode == "160000":
            failures.append(f"submodule needs explicit approval: {name}")
            continue
        size = int(git("cat-file", "-s", sha).strip())
        if size > MAX_SIZE:
            failures.append(f"file exceeds 5 MiB ({size} bytes): {name}")
    for failure in failures:
        print("FAIL:", failure)
    print(f"{'FAIL' if failures else 'PASS'}: {len(entries)} tracked files, {len(failures)} violations")
    return int(bool(failures))

if __name__ == "__main__":
    try:
        sys.exit(main())
    except (subprocess.CalledProcessError, OSError, ValueError) as exc:
        print("FAIL: check could not complete:", exc, file=sys.stderr)
        sys.exit(2)
