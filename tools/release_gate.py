"""Fail-closed release gate. Local fixtures never authorize production."""
from __future__ import annotations
import json
import sys
from pathlib import Path
REQUIRED = {
    "G0": ("contracts_approved","sql_environment","source_permissions"),
    "G1": ("unit_contract","sql_migrations","security_negative"),
    "G2": ("real_source_integrations","integration","late_revision","acl_export"),
    "G3": ("sql_load","restore","upgrade"),
    "G4": ("uat","operations_approval"),
    "G5": ("production_approval","rollback_verified"),
}
def evaluate(evidence: dict[str,str]) -> dict[str,str]:
    verdict = {}
    previous = True
    for gate, checks in REQUIRED.items():
        passed = previous and all(evidence.get(check) == "PASS" for check in checks)
        verdict[gate] = "PASS" if passed else "BLOCKED"
        previous = passed
    return verdict
def main():
    if len(sys.argv)!=2:
        print("usage: release_gate.py <approved evidence json>",file=sys.stderr)
        return 2
    try:
        payload=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
        if not isinstance(payload,dict) or any(v not in ("PASS","FAIL","NOT RUN") for v in payload.values()):
            raise ValueError("expected a JSON object with PASS/FAIL/NOT RUN evidence")
    except (OSError,ValueError,TypeError) as e:
        print("BLOCKED: invalid evidence", file=sys.stderr)
        return 2
    result=evaluate(payload)
    print(json.dumps(result,indent=2))
    return int(result["G5"] != "PASS")
if __name__=="__main__":
    sys.exit(main())
