"""Narrow local heuristic check of staged/HEAD text. Never print matched values."""
from __future__ import annotations
import re
import subprocess
import sys

PATTERNS = {
    "private-key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"),
    "github-token": re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{30,})\b"),
    "aws-access-key-id": re.compile(r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
}

def categories(text: str) -> list[str]:
    return [k for k,pattern in PATTERNS.items() if pattern.search(text)]

def main() -> int:
    if len(sys.argv)>2 or (len(sys.argv)==2 and sys.argv[1]!="--staged"):
        return 2
    staged=len(sys.argv)==2
    try:
        paths=subprocess.check_output(["git","ls-files","-z"] if staged else ["git","ls-tree","--name-only","-r","-z","HEAD"])
        failures=0
        for raw in paths.split(b"\0"):
            if not raw: continue
            path=raw.decode("utf-8","surrogateescape")
            # Only tracked contents; skip non-text blobs, already handled by check_repo.
            data=subprocess.check_output(["git","show",(":" if staged else "HEAD:")+path])
            if b"\0" in data: continue
            for category in categories(data.decode("utf-8",errors="replace")):
                print(f"FAIL: suspicious {category} in {path}")
                failures+=1
        print(f"{'FAIL' if failures else 'PASS'}: heuristic content scan; {failures} findings")
        return int(bool(failures))
    except (OSError,subprocess.CalledProcessError):
        print("FAIL: could not inspect Git objects",file=sys.stderr);return 2
if __name__=="__main__":
    sys.exit(main())
