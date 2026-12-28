"""Offline-first, two-source SQL Server metadata wizard, never reads business rows."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from .agent_read import ident
from .pilot_diagnostics import diagnose
from .pilot_preflight import DOMAINS, FIELDS

# Name hints are deliberately generic. A match is a proposal, not semantics.
ALIASES = {
    "record_id": ("recordid","eventid","id"),
    "event_time": ("eventtime","occurredat","occurredatutc","observedat","sampletime","daytime"),
    "modified_time": ("modifiedtime","modifiedat","updatedat","modifiedatutc"),
    "product": ("product","productname","application","applicationname","program","appname"),
    "utility": ("utility","utilityname","function","func"),
    "user": ("user","username","userid","account","usersam"),
    "device": ("device","devicename","hostname","computername"),
}
TEXT = {"char","nchar","varchar","nvarchar"}
TIME = {"datetime","datetime2","datetimeoffset","smalldatetime"}
KEY = TEXT | {"tinyint","smallint","int","bigint","uniqueidentifier"}
NEXT = {
    "approval":"Obtain DBA approval for the metadata check (no business rows).",
    "configuration":"Check the environment profile, expected database and TLS policy.",
    "driver":"Ask IT to verify pyodbc and the approved ODBC driver architecture.",
    "connection":"Check the specific driver reason with IT; do not retry automatically.",
    "database_identity":"Ask DBA to confirm database and absence of privileged role membership.",
    "server_permissions":"Ask DBA to review effective server permissions.",
    "database_permissions":"Ask DBA to review effective database permissions.",
    "object_permissions":"Ask DBA to review SELECT-only rights on the approved object.",
    "column_metadata":"Check exact object spelling and visible column metadata.",
    "key_metadata":"Ask DBA for the unique key definition; do not guess an ID.",
    "object_inventory":"Narrow the approved schema or ask DBA for an explicit object.",
    "schema_metadata_only":"Select an approved object from the private inventory and rerun.",
    "local_configuration_only":"Obtain DBA approval before any network check.",
    "mapping_review":"Review private candidates, types, keys and time semantics with the owner.",
}


def validate_profile(profile):
    if not isinstance(profile, dict) or set(profile) != set(DOMAINS):
        raise ValueError("exactly two source sections required")
    for domain in DOMAINS:
        item = profile[domain]
        if not isinstance(item,dict) or set(item)!={"database","schema","object","columns"}:
            raise ValueError("invalid wizard profile")
        if not isinstance(item["database"],str) or not item["database"].strip() or len(item["database"])>128 or any(ord(c)<32 for c in item["database"]):
            raise ValueError("invalid database")
        ident(item["schema"])
        if item["object"] is not None:
            ident(item["object"])
        cols=item["columns"]
        if not isinstance(cols,dict) or not set(cols)<=FIELDS[domain]|{"modified_time","product"} or (item["object"] is None and cols):
            raise ValueError("invalid mapping")
        for value in cols.values():
            ident(value)
        if len({v.casefold() for v in cols.values()})!=len(cols):
            raise ValueError("duplicate mapped column")
    if profile["programs"]["database"].casefold()==profile["utilities"]["database"].casefold():
        raise ValueError("distinct databases required")


def compatible(field, column):
    sql_type=column["sql_type"].casefold()
    return sql_type in (KEY if field=="record_id" else TIME if field in {"event_time","modified_time"} else TEXT)


def inspect_mapping(domain, selected, columns, keys):
    """Inspect explicit maps and propose name/type matches without inventing keys."""
    by_name={c["name"]:c for c in columns}
    if len(by_name)!=len(columns):
        raise ValueError("duplicate metadata")
    unique={k["columns"][0] for k in keys if len(k["columns"])==1}
    fields=sorted(FIELDS[domain]|{"modified_time"}|(set(selected)&{"product"}))
    rows={}
    for field in fields:
        def eligible(c):
            return compatible(field,c) and (field!="record_id" or (c["name"] in unique and not c["nullable"]))
        candidates=[]
        for col in columns:
            name=col["name"]
            normalized=name.replace("_","").casefold()
            if normalized in ALIASES[field] and eligible(col):
                try: ident(name)
                except Exception: continue
                candidates.append(name)
        actual=selected.get(field)
        if actual is None:
            status="suggested" if len(candidates)==1 else "ambiguous" if candidates else "unmapped"
        elif actual not in by_name:
            status="missing_exact_column"
        elif not compatible(field,by_name[actual]):
            status="incompatible_type"
        elif field=="record_id" and not eligible(by_name[actual]):
            status="unconfirmed_unique_nonnull_key"
        elif by_name[actual]["nullable"]:
            status="nullable_requires_rule"
        else:
            status="structurally_compatible"
        rows[field]={"selected":actual,"status":status,"candidates":candidates}
    blockers=[k for k in sorted(FIELDS[domain]) if rows[k]["status"]!="structurally_compatible"]
    return {"fields":rows,"structural_mapping_complete":not blockers,"blocking_fields":blockers,
            "semantic_confirmation_required":["identity_immutability","timestamp_timezone","late_arrival_policy",
             "observation_or_utility_semantics"] + (["duration_units"] if domain=="utilities" else ["license_entitlement_semantics"]),
            "incremental_read_approved":False,"production_ready":False}


def run(profile, *, approved=False, diagnostic=diagnose):
    validate_profile(profile)
    public={"scope":"metadata_only","production_ready":False,"sources":{}}
    private={"scope":"metadata_only","sources":{}}
    for domain in DOMAINS:
        item=profile[domain]
        target={"source":domain,"database":item["database"]}
        if approved:
            target.update(schema=item["schema"],object_name=item["object"],approved=True,
                          inventory=item["object"] is None,key_metadata=item["object"] is not None)
        else:
            target["local_only"]=True
        outcome=diagnostic(**target)
        status,stage=outcome["status"],outcome["stage"]
        brief={"status":status,"stage":stage}
        if "reason" in outcome: brief["reason"]=outcome["reason"]
        details={"target":item}
        if status=="PASS" and "objects" in outcome:
            details["objects"]=outcome["objects"]
            brief["object_count"]=len(outcome["objects"])
        if status=="PASS" and "columns" in outcome:
            details.update(columns=outcome["columns"],keys=outcome["keys"])
            review=inspect_mapping(domain,item["columns"],details["columns"],details["keys"])
            details["mapping_review"]=review
            brief.update(stage="mapping_review",column_count=len(details["columns"]),
                         declared_unique_keys=len(details["keys"]),blocking_fields=review["blocking_fields"],
                         structural_mapping_complete=review["structural_mapping_complete"],
                         status="REVIEW" if review["structural_mapping_complete"] else "BLOCKED")
        brief["next_step"]=NEXT.get(brief["stage"],"Review local configuration with DBA; no automatic retry.")
        brief["next_step_ru"]={
            "approval":"Получить согласование DBA на метаданные.",
            "configuration":"Проверить ODBC-профиль, имя БД и обязательный TLS.",
            "driver":"Проверить Python/pyodbc и драйвер с ИТ.",
            "connection":"Передать категорию ошибки ИТ; не повторять автоматически.",
            "database_identity":"Проверить имя БД и отсутствие привилегированных ролей.",
            "server_permissions":"DBA: проверить эффективные права сервера.",
            "database_permissions":"DBA: проверить эффективные права базы.",
            "object_permissions":"DBA: проверить права SELECT согласованного объекта.",
            "column_metadata":"Проверить точные имена объекта и полей.",
            "key_metadata":"Запросить объявленный уникальный ключ; не выдумывать ID.",
            "object_inventory":"Уточнить разрешённую схему или конкретный объект.",
            "schema_metadata_only":"Выбрать согласованный объект из локального результата.",
            "local_configuration_only":"Получить разрешение DBA перед сетевой проверкой.",
            "mapping_review":"Подтвердить сопоставление, ключ, время и семантику с владельцем."
        }.get(brief["stage"],"Проверить профиль с DBA; без автоматических повторов.")
        public["sources"][domain]=brief
        private["sources"][domain]=details
    public["status"]="PASS" if not approved and all(x["status"]=="PASS" for x in public["sources"].values()) else (
        "REVIEW" if all(x["status"] in {"PASS","REVIEW"} for x in public["sources"].values()) else "BLOCKED")
    return public,private


def add_arguments(parser):
    parser.add_argument("profile",type=Path,help="Private JSON profile outside repository")
    parser.add_argument("--approved",action="store_true",help="DBA approved the explicit schema/object metadata requests")
    parser.add_argument("--private-out",type=Path,help="New JSON outside repository, never transmit to external AI")


def _outside(path,root):
    p=path.resolve()
    return p!=root and root not in p.parents


def run_cli(args, *, forbidden_root, emit=None):
    emit=emit or (lambda value: print(json.dumps(value,ensure_ascii=True,sort_keys=True)))
    root=forbidden_root.resolve()
    try:
        if not _outside(args.profile,root) or args.profile.stat().st_size>65536:
            raise ValueError()
        if args.approved and args.private_out is None:
            raise ValueError("approved metadata requires a private destination")
        if args.private_out is not None:
            if not args.approved or not _outside(args.private_out,root) or args.private_out.exists() or args.private_out.is_symlink() or not args.private_out.parent.is_dir():
                raise ValueError()
        profile=json.loads(args.profile.read_text(encoding="utf-8"))
        public,private=run(profile,approved=args.approved)
        if args.private_out is not None:
            with args.private_out.open("x",encoding="utf-8") as target:
                json.dump(private,target,ensure_ascii=True,indent=2)
                target.write("\n")
            public["private_metadata_written"]=True
        emit(public)
        return 0 if public["status"] in ("PASS","REVIEW") else 2
    except (OSError,ValueError,TypeError,KeyError):
        emit({"status":"BLOCKED","stage":"profile_or_metadata","production_ready":False})
        return 2


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    add_arguments(parser)
    return run_cli(parser.parse_args(),forbidden_root=Path(__file__).resolve().parents[2])


if __name__=="__main__":
    raise SystemExit(main())
