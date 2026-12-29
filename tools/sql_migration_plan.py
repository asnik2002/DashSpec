"""Offline renderer; never connects to SQL Server. Review generated script in an approved test DB only."""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/"sql"/"migrations"
DB_PATTERN=re.compile(r"DashSpec_Test_[A-Za-z0-9_]{1,64}\Z")
ID_PATTERN=re.compile(r"[0-9]{4}_[a-z0-9_]+\Z")

def load_plan(root: Path=ROOT) -> list[dict]:
    data=json.loads((root/"manifest.json").read_text(encoding="utf-8"))
    if data.get("dialect")!="Microsoft SQL Server T-SQL":
        raise ValueError("unexpected dialect")
    entries=data["migrations"]; seen=set(); previous=""
    if not entries: raise ValueError("empty manifest")
    for entry in entries:
        mid=entry["id"]
        if not ID_PATTERN.fullmatch(mid) or mid in seen or mid<=previous or entry["file"]!=mid+".sql":
            raise ValueError("invalid migration order or identifier")
        if not set(entry["depends_on"])<=seen: raise ValueError("missing dependency")
        file=root/entry["file"]
        if file.is_symlink() or not file.is_file(): raise ValueError("invalid file")
        content=file.read_bytes()
        if hashlib.sha256(content).hexdigest()!=entry["sha256"]:
            raise ValueError(f"checksum mismatch: {mid}")
        body=content.decode("utf-8")
        if re.search(r"^\s*GO\s*(?:--.*)?$",body,re.M|re.I): raise ValueError("GO not supported")
        if re.search(r"^\s*(?:USE|CREATE DATABASE|DROP DATABASE|ALTER DATABASE)\b",body,re.M|re.I):
            raise ValueError("database scope change forbidden")
        seen.add(mid); previous=mid
    if {x.name for x in root.glob("*.sql")}!={x["file"] for x in entries}: raise ValueError("unmanifested SQL file")
    return entries

def render(database: str, root: Path=ROOT) -> str:
    if not DB_PATTERN.fullmatch(database): raise ValueError("dedicated DashSpec_Test_ database required")
    entries=load_plan(root)
    lines=[
        "-- DRAFT / NON-RELEASE. Execute manually only after test DB approval and backup.",
        "-- Generated offline, never run automatically. SQL Server compatibility NOT RUN.",
        f"IF DB_NAME() <> N'{database}' THROW 51000, 'Wrong test database', 1;",
        "SET XACT_ABORT ON;", "BEGIN TRY", "BEGIN TRANSACTION;",
        "DECLARE @result int;",
        "EXEC @result = sys.sp_getapplock @Resource=N'DashSpecMigrationV1', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000;",
        "IF @result < 0 THROW 51001, 'Cannot lock migration journal', 1;",
        "IF SCHEMA_ID(N'dbmeta') IS NULL EXEC(N'CREATE SCHEMA dbmeta AUTHORIZATION dbo');",
        "IF OBJECT_ID(N'dbmeta.migration_history',N'U') IS NULL",
        "CREATE TABLE dbmeta.migration_history (migration_id varchar(128) NOT NULL PRIMARY KEY, sha256 char(64) NOT NULL, applied_at_utc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME());",
        "DECLARE @expected TABLE (migration_id varchar(128) PRIMARY KEY, sha256 char(64));",
    ]
    for ent in entries:
        lines.append(f"INSERT INTO @expected VALUES ('{ent['id']}','{ent['sha256']}');")
    lines += ["IF EXISTS (SELECT 1 FROM dbmeta.migration_history h LEFT JOIN @expected e ON e.migration_id=h.migration_id WHERE e.migration_id IS NULL OR e.sha256<>h.sha256)",
              "THROW 51002, 'Unknown migration or checksum mismatch', 1;",
              "IF EXISTS (SELECT 1 FROM dbmeta.migration_history h CROSS JOIN @expected e WHERE e.migration_id < h.migration_id AND NOT EXISTS (SELECT 1 FROM dbmeta.migration_history a WHERE a.migration_id=e.migration_id))",
              "THROW 51003, 'Migration history has a gap', 1;"]
    for ent in entries:
        mid=ent["id"]
        body=(root/ent["file"]).read_text(encoding="utf-8")
        # Dynamic batch compiles only during an unapplied migration. Escape T-SQL quotes.
        lines += [f"IF NOT EXISTS(SELECT 1 FROM dbmeta.migration_history WHERE migration_id='{mid}')",
                  "BEGIN", "EXEC sys.sp_executesql N'"+body.replace("'","''")+"';",
                  f"INSERT INTO dbmeta.migration_history(migration_id,sha256) VALUES ('{mid}','{ent['sha256']}');","END;"]
    lines += ["COMMIT TRANSACTION;", "END TRY", "BEGIN CATCH", "IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;", "THROW;", "END CATCH;"]
    return "\n".join(lines)+"\n"

def main() -> int:
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--render-sql",action="store_true")
    p.add_argument("--database")
    args=p.parse_args()
    try:
        if args.render_sql:
            if not args.database: raise ValueError("--database required")
            print(render(args.database),end="")
        else:
            print(json.dumps({"status":"DRY_PLAN_ONLY","migrations":load_plan()},indent=2))
    except (ValueError,KeyError,OSError) as e:
        print(f"BLOCKED: {e}",file=sys.stderr);return 2
    return 0
if __name__=="__main__": raise SystemExit(main())
