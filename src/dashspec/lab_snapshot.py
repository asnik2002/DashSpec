"""Offline synthetic SQLite lab bridge to the existing C-05 fixture format.

Not a production connector. No elapsed-time or license-seat inference.
"""
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path
import argparse
import json
import sqlite3

from .agent_read import ident
from .core import ContractError

FIELDS = {
    "process": ("id", "time", "product", "user", "device", "source", "event", "version"),
    "catalog": ("id", "name", "group", "purchased"),
    "utility": ("time", "product", "user", "device", "form", "function", "project",
                "role", "location", "version", "delta"),
}
RULE = "fixture-poll-presence-v2"


def validate_mapping(profile):
    if not isinstance(profile, dict) or set(profile) != {"scope", *FIELDS} or profile["scope"] != "synthetic-lab":
        raise ContractError("explicit synthetic-lab profile required")
    for kind, fields in FIELDS.items():
        m = profile[kind]
        if not isinstance(m, dict) or set(m) != {"table", "schema", "columns"} or not isinstance(m["columns"], dict):
            raise ContractError("invalid lab mapping")
        ident(m["table"])
        ident(m["schema"])
        if set(m["columns"]) != set(fields):
            raise ContractError("missing or unexpected logical aliases")
        for col in m["columns"].values():
            ident(col)
        if len({x.lower() for x in m["columns"].values()}) != len(fields):
            raise ContractError("duplicate physical columns")


def _bounds(start, end, limit):
    if type(limit) is not int or not 1 <= limit <= 100000:
        raise ContractError("row cap required (1..100000)")
    if type(start) is not date or type(end) is not date or not 1 <= (end-start).days <= 31:
        raise ContractError("explicit half-open date window (1..31 days)")


def select_plan(profile, kind, start, end, limit=100000, dialect="sqlite", *, after=None):
    """Parameterized bounded read. SQL Server output is a plan only, never executed."""
    validate_mapping(profile)
    _bounds(start, end, limit)
    if kind not in FIELDS or dialect not in ("sqlite", "sqlserver", "postgresql"):
        raise ContractError("unsupported lab source or dialect")
    if after is not None:
        if kind != "process" or not isinstance(after, tuple) or len(after)!=2 or type(after[1]) is not int:
            raise ContractError("process cursor requires timestamp and integer stable key")
        if dialect=="postgresql":
            if type(after[0]) is not datetime:raise ContractError("native PostgreSQL timestamp cursor required")
        elif not isinstance(after[0],str):raise ContractError("text timestamp cursor required")
        _stamp(after[0], start, end)
    m = profile[kind]
    columns = m["columns"]
    def quote(name):
        ident(name)
        return '"'+name+'"' if dialect=="postgresql" else ident(name)
    marker = "%s" if dialect=="postgresql" else "?"
    projection = ", ".join(f"{quote(columns[k])} AS {quote(k)}" for k in FIELDS[kind])
    table = quote(m["table"])
    if dialect != "sqlite":
        table = quote(m["schema"]) + "." + table
    sql = "SELECT " + ("TOP (?) " if dialect == "sqlserver" else "") + projection + " FROM " + table
    params = [limit+1] if dialect == "sqlserver" else []
    if kind != "catalog":
        stamp = quote(columns["time"])
        sql += f" WHERE {stamp} >= {marker} AND {stamp} < {marker}"
        params.extend((datetime.combine(start,datetime.min.time()),datetime.combine(end,datetime.min.time()))
                      if dialect=="postgresql" else (start.isoformat(),end.isoformat()))
        if after is not None:
            key=quote(columns["id"])
            sql += f" AND ({stamp} > {marker} OR ({stamp} = {marker} AND {key} > {marker}))"
            params.extend((after[0],after[0],after[1]))
        sql += f" ORDER BY {stamp}"
        if kind == "process":
            sql += ", " + quote(columns["id"])
    else:
        sql += " ORDER BY " + quote(columns["id"])
    if dialect != "sqlserver":
        sql += " LIMIT " + marker
        params.append(limit+1)
    return sql, tuple(params)


def _connect(path):
    path = Path(path).resolve(strict=True)
    if not path.is_file():
        raise ContractError("local source file required")
    db = sqlite3.connect(path.as_uri()+"?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA query_only=ON")
    db.execute("BEGIN")
    return db


def _read(db, profile, kind, start, end, limit, *, process_page_size=None):
    m = profile[kind]
    exists = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? COLLATE BINARY", (m["table"],)).fetchone()
    if not exists:
        raise ContractError("mapped table not found")
    info = db.execute("PRAGMA table_info("+ident(m["table"])+")").fetchall()
    if not set(m["columns"].values()) <= {r["name"] for r in info}:
        raise ContractError("exact physical column missing")
    if kind != "utility" and [r["name"] for r in info if r["pk"]] != [m["columns"]["id"]]:
        raise ContractError("single stable key required in local lab")
    if kind=="process" and process_page_size is not None:
        if type(process_page_size) is not int or not 1<=process_page_size<=10000:
            raise ContractError("bounded process page size required (1..10000)")
        rows=[];after=None
        # Same read-only transaction. The extra row is a sentinel, not a
        # silent truncation; timestamp+stable id handles equal timestamps.
        while True:
            size=min(process_page_size,limit-len(rows)+1)
            sql,params=select_plan(profile,kind,start,end,size,after=after)
            # select_plan normally asks for one extra row; here the page
            # budget already includes the global overflow sentinel.
            page=[dict(row) for row in db.execute(sql,(*params[:-1],size))]
            if len(rows)+len(page)>limit:
                raise ContractError("row cap exceeded: narrow the date window")
            if page:
                cursor=(page[-1]["time"],page[-1]["id"])
                if type(cursor[0]) is not str or type(cursor[1]) is not int:
                    raise ContractError("stable integer process cursor required")
                _stamp(cursor[0],start,end)
                if cursor==after:raise ContractError("nonadvancing process cursor")
                rows.extend(page);after=cursor
            if len(page)<size:return rows
    sql, params = select_plan(profile, kind, start, end, limit)
    rows = [dict(row) for row in db.execute(sql, params)]
    if len(rows) > limit:
        raise ContractError("row cap exceeded: narrow the date window")
    return rows


def _marker(value, prefix):
    if not isinstance(value, str) or not value.startswith(prefix) or any(ord(c)<32 for c in value):
        raise ContractError("synthetic markers required")
    return value


def _stamp(value, start, end):
    # Explicitly UTC only for synthetic process observations; utility time has no UTC claim.
    try:
        dt = value if type(value) is datetime else datetime.fromisoformat(value)
        if dt.tzinfo is not None or not start <= dt.date() < end:
            raise ValueError()
        return dt
    except (ValueError, TypeError) as exc:
        raise ContractError("invalid synthetic timestamp") from exc


def _iso(dt):
    return dt.isoformat(timespec="milliseconds")+"Z"


def read_sqlite_rows(profile, process_file, utility_file, start, end, limit=100000, *, process_page_size=None):
    """Read bounded raw synthetic lab rows under independent source transactions."""
    validate_mapping(profile)
    _bounds(start, end, limit)
    if Path(process_file).resolve() == Path(utility_file).resolve() or Path(process_file).samefile(utility_file):
        raise ContractError("independent source files required")
    with closing(_connect(process_file)) as db:
        catalog = _read(db, profile, "catalog", start, end, limit)
        process = _read(db, profile, "process", start, end, limit,process_page_size=process_page_size)
    with closing(_connect(utility_file)) as db:
        utility = _read(db, profile, "utility", start, end, limit)
    return catalog,process,utility


def snapshot(profile, process_file, utility_file, start, end, limit=100000):
    return normalize_snapshot(*read_sqlite_rows(profile,process_file,utility_file,start,end,limit),start,end)


def normalize_snapshot(catalog, process, utility, start, end):
    """Shared normalization for explicitly synthetic, already bounded SQL reads."""
    _bounds(start,end,100000)
    if any(len(rows)>100000 for rows in (catalog,process,utility)):
        raise ContractError("row cap exceeded")
    products = {}
    for row in catalog:
        if type(row["id"]) is not int or row["id"] in products:
            raise ContractError("invalid product key")
        _marker(row["name"], "DEMO ")
        if row["purchased"] is not None and (type(row["purchased"]) is not int or row["purchased"] < 0):
            raise ContractError("invalid synthetic purchased quantity")
        products[row["id"]] = row
    names = Counter(r["name"] for r in catalog)
    grouped = defaultdict(list)
    versions = Counter()
    seen = set()
    for row in process:
        if row["source"] != "DEMO" or row["event"] != "ProcessSeen":
            raise ContractError("unsupported observation semantics: synthetic ProcessSeen only")
        key = row["id"]
        if type(key) is not int or key in seen or row["product"] not in products:
            raise ContractError("invalid event identity or catalog reference")
        seen.add(key)
        product = products[row["product"]]
        label = product["name"] if names[product["name"]] == 1 else f'{product["name"]} [#:{product["id"]}]'
        user = _marker(row["user"], "demo_")
        device = _marker(row["device"], "DEMO-")
        dt = _stamp(row["time"], start, end)
        slot = dt.replace(minute=dt.minute//5*5, second=0, microsecond=0)
        grouped[slot, label, user, device].append(f"fixture-lab-{key}")
        versions[label, str(row["version"] or "unknown")] += 1
    if len({p["name"] if names[p["name"]]==1 else f'{p["name"]} [#:{p["id"]}]' for p in catalog}) != len(products):
        raise ContractError("ambiguous product labels")
    utility_counts = {k: Counter() for k in ("product", "form", "function", "project", "role", "location", "version")}
    null_delta = 0
    for row in utility:
        _marker(row["user"], "demo_")
        _marker(row["device"], "DEMO-")
        _marker(row["product"], "DEMO ")
        _stamp(row["time"], start, end)
        for k, counts in utility_counts.items():
            counts[str(row[k]) if row[k] is not None else "unknown"] += 1
        null_delta += row["delta"] is None
    metrics = []
    computed = _iso(datetime.combine(end, datetime.min.time()))
    for (slot, product, user, device), refs in sorted(grouped.items()):
        metrics.append({"metric_id":"observed_process_count", "definition_version":RULE,
            "dimensions":{"product_id":product,"user_id":user,"device_id":device},
            "period":{"from":_iso(slot),"to":_iso(slot+timedelta(minutes=5))},
            "grain":"5m","value":1,"unit":"process","quality":"confirmed","coverage":1,
            "source":{"source_id":"SRC-POLL","channel_id":"POLL","source_record_refs":refs,
                      "mapping_version":"fixture-lab-v1","rule_version":RULE,
                      "resolution_reason":"synthetic-observation-bucket","revision":1},
            "authorization_context":"fixture-only","computed_at":computed,
            "day_status":"closed","comparison_compatible":False})
    return {"data_mode":"fixture","business_day":end.isoformat(),"metrics":metrics}, {
        "scope":"synthetic-lab","start":start.isoformat(),"end_exclusive":end.isoformat(),
        "source_rows":{"process":len(process),"utility":len(utility),"catalog":len(catalog)},
        "presence_slots":len(metrics),"deduplicated_observations":len(process)-len(metrics),
        "versions":[{"product":p,"version":v,"observations":n} for (p,v),n in sorted(versions.items())],
        "utility_counts":{k:dict(sorted(v.items())) for k,v in utility_counts.items()},
        "utility_null_delta":null_delta,"utility_duration":None,"utility_identity":"unconfirmed",
        "license_usage":None,"catalog_purchased":catalog,
        "limitations":["synthetic only","independent read snapshots","no utility time zone or duration semantics",
                       "no real entitlement or license usage evidence","no production mapping approval"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("profile","process-file","utility-file","start","end","fixture-out","summary-out"):
        parser.add_argument("--"+arg, required=True)
    parser.add_argument("--limit", type=int, default=100000)
    a = parser.parse_args()
    try:
        paths = [Path(v).resolve() for v in (a.profile,a.process_file,a.utility_file,a.fixture_out,a.summary_out)]
        if len(set(paths)) != len(paths) or any(p.exists() for p in paths[3:]):
            raise ContractError("distinct new output paths required")
        profile = json.loads(paths[0].read_text(encoding="utf-8"))
        fixture, summary = snapshot(profile, paths[1], paths[2], date.fromisoformat(a.start), date.fromisoformat(a.end), a.limit)
        for path, data in zip(paths[3:], (fixture,summary)):
            with path.open("x", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, separators=(",",":"), allow_nan=False)
        print("PASS: synthetic snapshot; production NOT RUN")
    except (ContractError, OSError, ValueError, sqlite3.Error):
        parser.exit(2, "BLOCKED: invalid mapping, source, window or output; inspect locally.\n")


if __name__ == "__main__":
    main()
