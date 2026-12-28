"""Local, explicit SQL Server readiness diagnostics. No business rows or writes."""
from __future__ import annotations
import argparse
import json
import os
import re
import sys
from pathlib import Path
from .agent_read import ident
from .enterprise_sql import odbc_connector
from .pilot_preflight import DOMAINS, probe

DRIVERS = {"ODBC Driver 17 for SQL Server", "ODBC Driver 18 for SQL Server"}
# Explicit attributes only; DSN/FILEDSN, alternate addresses and unknown aliases
# are rejected rather than interpreted differently by the actual ODBC driver.
KEYS = {"driver", "server", "database", "encrypt", "trustservercertificate",
        "trusted_connection", "uid", "pwd", "applicationintent", "app", "hostnameincertificate"}

def parse_connection_string(value):
    """Conservative ODBC attribute parser; never include values in exceptions."""
    if not isinstance(value, str) or not value or len(value)>8192 or any(ord(c)<32 for c in value):
        raise ValueError("invalid_connection_profile")
    out={}; i=0
    while i<len(value):
        if value[i]==";":
            i+=1; continue
        m=re.match(r"([A-Za-z_][A-Za-z_0-9]*)\s*=",value[i:])
        if not m: raise ValueError("invalid_connection_profile")
        key=m.group(1).casefold();i+=m.end()
        if key not in KEYS or key in out: raise ValueError("unsupported_or_duplicate_attribute")
        if i<len(value) and value[i]=="{":
            i+=1; chars=[]
            while i<len(value):
                c=value[i];i+=1
                if c=="}":
                    if i<len(value) and value[i]=="}":
                        chars.append("}");i+=1
                    else: break
                else: chars.append(c)
            else: raise ValueError("invalid_connection_profile")
            v="".join(chars)
            if i<len(value) and value[i]!=";": raise ValueError("invalid_connection_profile")
        else:
            j=value.find(";",i)
            if j<0: j=len(value)
            v=value[i:j];i=j
            if "{" in v or "}" in v or v!=v.strip(): raise ValueError("invalid_connection_profile")
        out[key]=v
        if i<len(value): i+=1
    return out

def connection_policy(value, expected_database):
    attrs=parse_connection_string(value)
    driver=attrs.get("driver")
    if driver not in DRIVERS: raise ValueError("approved_driver_required")
    if not attrs.get("server") or attrs.get("database")!=expected_database:
        raise ValueError("expected_database_profile_mismatch")
    encrypt=attrs.get("encrypt","").casefold()
    if encrypt!="yes" and not (driver=="ODBC Driver 18 for SQL Server" and encrypt in {"mandatory","strict"}):
        raise ValueError("tls_required")
    if attrs.get("trustservercertificate","").casefold()!="no":
        raise ValueError("certificate_validation_required")
    trusted=attrs.get("trusted_connection","").casefold()
    if trusted=="yes":
        if "uid" in attrs or "pwd" in attrs: raise ValueError("ambiguous_authentication")
    elif trusted in {"","no"} and attrs.get("uid") and attrs.get("pwd"):
        pass
    else: raise ValueError("approved_authentication_required")
    if "applicationintent" in attrs and attrs["applicationintent"].casefold()!="readonly":
        raise ValueError("application_intent_not_readonly")
    return driver

def classify_odbc_error(error):
    # Only fixed reason categories; exception strings, addresses, login and
    # certificate details remain inside this function and never reach output.
    args=getattr(error,"args",())
    state=args[0] if args and isinstance(args[0],str) else ""
    message=" ".join(str(x) for x in args[1:] if isinstance(x,str)).casefold()
    if state in {"IM002","IM003","IM014"}: return "odbc_driver_or_bitness"
    if any(t in message for t in ("certificate","ssl provider","tls handshake","сертификат")): return "tls_or_certificate"
    if re.search(r"\(4060\)",message): return "database_access"
    if state=="28000" or re.search(r"\(18456\)",message): return "authentication"
    if state in {"HYT00","HYT01"}: return "timeout"
    if state in {"08001","08004","08S01","08003","08007"}: return "network_or_server_connection"
    if state in {"42S02","42S22"}: return "object_or_column_missing"
    if state=="42000": return "sql_permission_or_statement"
    return "unclassified_driver_error"

def installed_drivers():
    import pyodbc
    return pyodbc.drivers()

def diagnose(*, source, database, schema=None, object_name=None, approved=False, local_only=False,
             env=None, driver_inventory=installed_drivers, connector=odbc_connector, inventory=False, key_metadata=False):
    env=os.environ if env is None else env
    def result(status,stage,reason=None,**extra):
        d={"source":source if source in DOMAINS else "invalid","status":status,"stage":stage,"scope":"metadata_only","production_ready":False,**extra}
        if reason: d["reason"]=reason
        return d
    if source not in DOMAINS or not isinstance(database,str) or not database.strip() or len(database)>128 or any(ord(c)<32 for c in database):
        return result("BLOCKED","parameters","invalid_source_or_database")
    if ((schema is None)!=(object_name is None) and not (inventory and schema is not None and object_name is None)) or (local_only and schema is not None) or (inventory and (schema is None or object_name is not None or key_metadata)) or (key_metadata and object_name is None):
        return result("BLOCKED","parameters","object_pair_required")
    try:
        if schema is not None: ident(schema)
        if object_name is not None: ident(object_name)
    except Exception: return result("BLOCKED","parameters","unsupported_identifier")
    if not local_only and not approved:
        return result("BLOCKED","approval","dba_approval_required")
    value=env.get("DASHSPEC_"+source.upper()+"_ODBC")
    if not value: return result("NOT RUN","configuration","connection_not_configured")
    try: driver=connection_policy(value,database)
    except ValueError as error: return result("BLOCKED","configuration",str(error))
    try: present=driver in driver_inventory()
    except Exception: return result("BLOCKED","driver","pyodbc_or_driver_manager_unavailable")
    if not present: return result("BLOCKED","driver","configured_driver_not_installed")
    if local_only: return result("PASS","local_configuration_only")
    target={"database":database}
    if schema is not None: target.update(schema=schema,object=object_name)
    try:
        outcome=probe(connector(value,timeout=5),target,discovery=True,inventory=inventory,key_metadata=key_metadata,classify_error=classify_odbc_error)
    except Exception as error:
        return result("BLOCKED","connection",classify_odbc_error(error))
    return {**result(outcome["status"],outcome["stage"]),**outcome}

def add_arguments(parser):
    parser.add_argument("--source",choices=DOMAINS,required=True)
    parser.add_argument("--database",required=True,help="DBA-approved expected database")
    parser.add_argument("--schema")
    parser.add_argument("--object",dest="object_name")
    parser.add_argument("--local-only",action="store_true",help="No network or SQL call")
    parser.add_argument("--approved",action="store_true",help="DBA authorized this metadata-only check")
    parser.add_argument("--metadata-out",type=Path,help="New local JSON file for approved column metadata")

def run_cli(args, *, forbidden_root=None, emit=None):
    emit=emit or (lambda value: print(json.dumps(value,ensure_ascii=True,sort_keys=True)))
    output=args.metadata_out
    if output is not None:
        try:
            resolved=output.resolve()
            if args.schema is None or args.object_name is None or args.local_only or not args.approved or output.exists() or output.is_symlink() or not output.parent.is_dir() or (forbidden_root is not None and (resolved==forbidden_root.resolve() or forbidden_root.resolve() in resolved.parents)):
                raise ValueError
        except Exception:
            emit({"status":"BLOCKED","stage":"metadata_destination","production_ready":False});return 2
    outcome=diagnose(source=args.source,database=args.database,schema=args.schema,object_name=args.object_name,
                     approved=args.approved,local_only=args.local_only)
    columns=outcome.pop("columns",None)
    if columns is not None:
        outcome["column_count"]=len(columns)
        if output is not None:
            try:
                with output.open("x",encoding="utf-8") as f:
                    json.dump({"source":args.source,"database":args.database,"schema":args.schema,
                               "object":args.object_name,"columns":columns,"scope":"metadata_only"},f,ensure_ascii=True,indent=2)
                    f.write("\n")
                outcome["local_metadata_written"]=True
            except OSError:
                outcome.update(status="BLOCKED",stage="metadata_destination")
    emit(outcome)
    return 0 if outcome["status"]=="PASS" else 2
