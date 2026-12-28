"""Run only from an approved host, with an approved mapping outside Git."""
import argparse
import json
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from dashspec.pilot_preflight import preflight

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mapping", type=Path)
    parser.add_argument("--approved", action="store_true", help="DBA approved this metadata-only check")
    args = parser.parse_args()
    if not args.approved:
        parser.error("DBA approval required")
    try:
        if args.mapping.stat().st_size > 65536:
            raise ValueError("mapping too large")
        result = preflight(json.loads(args.mapping.read_text(encoding="utf-8")), os.environ)
    except Exception:
        print(json.dumps({"status": "BLOCKED", "stage": "mapping"}))
        return 2
    print(json.dumps(result, indent=2))
    return 0 if all(r["status"] == "PASS" for r in result["sources"].values()) else 2

if __name__ == "__main__":
    sys.exit(main())
