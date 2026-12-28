"""Explicit, metadata-only checks for two approved SQL Server source databases.

This is not a source adapter and never installs objects or reads business rows.
The caller must obtain DBA approval and grant least-privilege access separately.
"""
from contextlib import closing
from .agent_read import ident
from .enterprise_sql import odbc_connector

DOMAINS = ("programs", "utilities")
# Expected logical fields describe a pilot intake, not the existing physical schema.
FIELDS = {
    "programs": {"record_id", "event_time", "product", "user", "device"},
    "utilities": {"record_id", "event_time", "utility", "user", "device"},
}
SAFE_SERVER_PERMISSIONS = {"CONNECT SQL", "VIEW ANY DATABASE"}
SAFE_DB_PERMISSIONS = {"CONNECT", "SELECT", "VIEW DEFINITION", "VIEW ANY COLUMN ENCRYPTION KEY DEFINITION",
                       "VIEW ANY COLUMN MASTER KEY DEFINITION", "SHOWPLAN"}
SAFE_OBJECT_PERMISSIONS = {"SELECT", "VIEW DEFINITION"}

def validate_mapping(mapping):
    if not isinstance(mapping, dict) or set(mapping) != set(DOMAINS):
        raise ValueError("exactly two source mappings required")
    for domain in DOMAINS:
        source = mapping[domain]
        if not isinstance(source, dict) or set(source) != {"database", "schema", "object", "columns"}:
            raise ValueError("invalid source mapping")
        if not isinstance(source["database"], str) or not source["database"].strip() or len(source["database"]) > 128:
            raise ValueError("expected database required")
        ident(source["schema"]); ident(source["object"])
        cols = source["columns"]
        if not isinstance(cols, dict) or not FIELDS[domain].issubset(cols) or not set(cols) <= FIELDS[domain] | {"modified_time", "product"}:
            raise ValueError("required logical column mapping missing or unknown")
        if any(not isinstance(v, str) for v in cols.values()) or len({v.casefold() for v in cols.values()}) != len(cols):
            raise ValueError("distinct physical columns required")
        for name in cols.values(): ident(name)
    if mapping["programs"]["database"].casefold() == mapping["utilities"]["database"].casefold():
        raise ValueError("two distinct expected database names required")

def probe(connect, source, *, discovery=False, classify_error=None):
    """Return only a bounded categorical result; never emit identifiers or errors."""
    stage = "connection"
    try:
        with closing(connect()) as connection, closing(connection.cursor()) as cursor:
            stage = "database_identity"
            # Classic fixed roles exist across supported SQL Server versions.
            # Effective server permissions additionally detect custom roles/grants.
            server_roles = ("sysadmin","securityadmin","serveradmin","setupadmin",
                            "processadmin","diskadmin","dbcreator","bulkadmin")
            db_roles = ("db_owner","db_datawriter","db_ddladmin","db_securityadmin",
                        "db_accessadmin","db_backupoperator")
            checks = [f"IS_SRVROLEMEMBER('{role}')" for role in server_roles]
            checks.extend(f"IS_MEMBER('{role}')" for role in db_roles)
            cursor.execute("SELECT DB_NAME(), " + ", ".join(checks))
            row = cursor.fetchone()
            if not row or row[0] != source["database"] or len(row) != 1+len(checks) or any(type(v) is not int or v != 0 for v in row[1:]):
                return {"status": "BLOCKED", "stage": stage}
            stage = "server_permissions"
            cursor.execute("SELECT permission_name FROM sys.fn_my_permissions(NULL, 'SERVER')")
            permissions = {r[0] for r in cursor.fetchall()}
            if "CONNECT SQL" not in permissions or not permissions <= SAFE_SERVER_PERMISSIONS:
                return {"status": "BLOCKED", "stage": stage}
            stage = "database_permissions"
            cursor.execute("SELECT permission_name FROM sys.fn_my_permissions(NULL, 'DATABASE')")
            permissions = {r[0] for r in cursor.fetchall()}
            if "CONNECT" not in permissions or not permissions <= SAFE_DB_PERMISSIONS:
                return {"status": "BLOCKED", "stage": stage}
            if discovery and "schema" not in source:
                return {"status": "PASS", "stage": "database_metadata_only"}
            qualified = ident(source["schema"]) + "." + ident(source["object"])
            stage = "object_permissions"
            cursor.execute("SELECT permission_name FROM sys.fn_my_permissions(?, 'OBJECT')", qualified)
            permissions = {r[0] for r in cursor.fetchall()}
            if "SELECT" not in permissions or not permissions <= SAFE_OBJECT_PERMISSIONS:
                return {"status": "BLOCKED", "stage": stage}
            if discovery:
                stage = "column_metadata"
                cursor.execute(
                    "SELECT TOP (257) c.name, t.name, c.max_length, c.precision, c.scale, c.is_nullable "
                    "FROM sys.columns c JOIN sys.types t ON c.user_type_id=t.user_type_id "
                    "JOIN sys.objects o ON c.object_id=o.object_id "
                    "JOIN sys.schemas s ON o.schema_id=s.schema_id "
                    "WHERE s.name=? AND o.name=? AND o.type IN ('U','V') ORDER BY c.column_id",
                    source["schema"], source["object"])
                rows = cursor.fetchall()
                if not rows or len(rows) > 256:
                    return {"status": "BLOCKED", "stage": stage}
                columns = []
                for row in rows:
                    if len(row) != 6 or any(not isinstance(v, str) or not v or len(v)>128 for v in row[:2]) or any(type(v) is not int for v in row[2:5]) or type(row[5]) not in (bool, int) or row[5] not in (0, 1):
                        return {"status": "BLOCKED", "stage": stage}
                    columns.append(dict(zip(("name","sql_type","max_length_bytes","precision","scale","nullable"), (*row[:5], bool(row[5])))))
                return {"status": "PASS", "stage": "column_metadata_only", "columns": columns}
            stage = "projection"
            projection = ", ".join(ident(v) for v in source["columns"].values())
            cursor.execute("SELECT TOP (0) " + projection + " FROM " + qualified)
            if len(cursor.description or ()) != len(source["columns"]):
                return {"status": "BLOCKED", "stage": stage}
            return {"status": "PASS", "stage": "metadata_only"}
    except Exception as error:
        result = {"status": "BLOCKED", "stage": stage}
        if classify_error is not None:
            result["reason"] = classify_error(error)
        return result

def preflight(mapping, env, connector=odbc_connector):
    validate_mapping(mapping)
    result = {}
    for domain in DOMAINS:
        connection_string = env.get("DASHSPEC_" + domain.upper() + "_ODBC")
        if not connection_string:
            result[domain] = {"status": "NOT RUN", "stage": "connection_not_configured"}
        else:
            try:
                result[domain] = probe(connector(connection_string, timeout=5), mapping[domain])
            except Exception:
                result[domain] = {"status": "BLOCKED", "stage": "connection"}
    return {"sources": result, "scope": "metadata_only", "production_ready": False}
