"""Offline candidate boot diagnostic; not a server or an authorized production launcher."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from .core import ContractError, load_registry, navigation, CONTRACT_VERSION

def main() -> int:
    parser = argparse.ArgumentParser(description="DashSpec candidate foundation boot check (no network)")
    parser.add_argument("--profile", choices=("test","demo","production"), default="test")
    parser.add_argument("--registry", type=Path, default=Path("contracts/modules.json"))
    parser.add_argument("--enable", action="append", default=[])
    args=parser.parse_args()
    try:
        rows=load_registry(args.registry)
        active=navigation(rows,set(args.enable),args.profile)
    except (OSError,ValueError,KeyError,TypeError) as exc:
        print(json.dumps({"status":"BLOCKED","reason":str(exc) if isinstance(exc,ContractError) else "invalid_registry"}))
        return 1
    print(json.dumps({"status":"CANDIDATE_BOOT_OK","profile":args.profile,"contract_version":CONTRACT_VERSION,
                      "registered_modules":len(rows),"navigation":active,"production_enabled":False}))
    return 0
if __name__=="__main__":
    raise SystemExit(main())
