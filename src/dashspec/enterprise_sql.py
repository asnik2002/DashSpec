"""Read-only SQL Server test adapter; no production authorization implied."""
from datetime import date
from contextlib import closing
from hashlib import sha256
import json
import re

DIMENSIONS = {"programs": ("daily_product", "product_id"), "users": ("daily_user", "user_id"), "computers": ("daily_device", "device_id")}

# Test-mode pages are serialized to JavaScript; fail closed on values that
# cannot be represented exactly in the existing numeric response format.
MAX_SAFE_INTEGER = 2**53 - 1

def _count(value, *, minimum=0, maximum=MAX_SAFE_INTEGER):
    if type(value) is not int or not minimum <= value <= maximum:
        raise RuntimeError("invalid or unrepresentable test SQL integer")
    return value

def _normalize_filter(value):
    if value is None:
        return None
    if type(value) is int and 1 <= value <= 2147483647:
        return value
    if type(value) in (list, tuple) and 1 <= len(value) <= 100 and all(type(v) is int and 1 <= v <= 2147483647 for v in value):
        values=sorted(set(value))
        return values[0] if len(values)==1 else values
    raise ValueError("invalid filter")

def _add_filter(clauses, params, column, value):
    if type(value) is list:
        clauses.append(f"{column} IN (" + ",".join("?" for _ in value) + ")")
        params.extend(value)
    elif value is not None:
        clauses.append(f"{column}=?")
        params.append(value)

class PageRevisionChanged(RuntimeError):
    """Test report must restart because its observed generation set changed."""

def _generation_manifest(cursor, start, end):
    # Include dirty days and absent days in the revision identity (absence is
    # represented by the lack of an entry, not by a zero observation).
    cursor.execute(
        "SELECT COALESCE(g.slot_day,d.slot_day),g.generation,d.generation "
        "FROM bigdata.day_generation g FULL OUTER JOIN bigdata.dirty_day d "
        "ON g.slot_day=d.slot_day WHERE COALESCE(g.slot_day,d.slot_day)>=? "
        "AND COALESCE(g.slot_day,d.slot_day)<? ORDER BY COALESCE(g.slot_day,d.slot_day)",
        start,end)
    manifest={}
    previous=None
    rows=cursor.fetchall()
    if len(rows)>(end-start).days:
        raise RuntimeError("invalid generation manifest size")
    for row in rows:
        if len(row)!=3:
            raise RuntimeError("invalid generation manifest shape")
        day,generation,dirty=row
        if type(day) is not date or not start<=day<end or (previous is not None and day<=previous):
            raise RuntimeError("invalid generation manifest day")
        _count(generation,minimum=1)
        if dirty is not None:
            _count(dirty,minimum=1)
            if dirty!=generation:
                raise RuntimeError("inconsistent dirty generation")
        manifest[day]=(generation,dirty)
        previous=day
    return manifest

def _page_revision(database,dimension,start,end,limit,ids,manifest):
    data=[database,dimension,start.isoformat(),end.isoformat(),limit,sorted(ids.items()),
          [(day.isoformat(),*values) for day,values in manifest.items()]]
    return sha256(json.dumps(data,separators=(",",":"),ensure_ascii=True).encode("ascii")).hexdigest()

def _daily_items(rows, *, dimension, key, metrics, start, end, limit, expected_id):
    if len(rows)>limit+1:
        raise RuntimeError("test SQL page exceeds requested bound")
    items=[]
    previous=None
    generations={}
    for row in rows:
        if len(row)!=6:
            raise RuntimeError("invalid test SQL row shape")
        day,ident,observations,distinct_a,distinct_b,generation=row
        if type(day) is not date or not start<=day<end:
            raise RuntimeError("test SQL row outside requested date range")
        _count(ident,minimum=1,maximum=2147483647)
        if expected_id is not None and (ident not in expected_id if type(expected_id) is list else ident!=expected_id):
            raise RuntimeError("test SQL row outside requested identity")
        _count(observations)
        _count(distinct_a,maximum=observations)
        _count(distinct_b,maximum=distinct_a if dimension=="programs" else observations)
        _count(generation,minimum=1)
        grain=(day,ident)
        if previous is not None and grain<=previous:
            raise RuntimeError("duplicate or unordered test SQL grain")
        if generations.setdefault(day,generation)!=generation:
            raise RuntimeError("mixed test SQL day generation")
        previous=grain
        fields=("slot_day",key,*metrics,"generation")
        items.append(dict(zip(fields,(day.isoformat(),ident,observations,distinct_a,distinct_b,generation))))
    return items[:limit]

def _catalog_items(rows,limit,manifest):
    if len(rows)>limit+1:
        raise RuntimeError("test SQL catalog exceeds requested bound")
    previous=0
    items=[]
    for row in rows:
        if len(row)!=3:
            raise RuntimeError("invalid test SQL catalog shape")
        ident=_count(row[0],minimum=1,maximum=2147483647)
        day,generation=row[1:]
        _count(generation,minimum=1)
        # Internal witness from the earliest eligible fact day for this ID.
        # Do not expose it as an authoritative identity or completeness claim.
        if type(day) is not date or manifest.get(day)!=(generation,None):
            raise PageRevisionChanged("test catalog identity generation changed")
        if ident<=previous:
            raise RuntimeError("duplicate or unordered test SQL identity")
        previous=ident
        items.append({"id":ident})
    return items[:limit]

class SqlServerReadAdapter:
    def __init__(self, connect, *, approved_test_database):
        if not isinstance(approved_test_database,str) or not approved_test_database.startswith("DashSpec_Test_"):
            raise ValueError("approved test database required")
        self._connect=connect
        self._database=approved_test_database

    def _verify(self, cursor):
        cursor.execute("SELECT DB_NAME()")
        if cursor.fetchone()[0]!=self._database:
            raise RuntimeError("unexpected database")

    def health(self):
        try:
            with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
                self._verify(cur)
                for dimension,(table,key) in DIMENSIONS.items():
                    metrics=("unique_users, peak_users" if dimension=="programs" else
                             "unique_products, unique_devices" if dimension=="users" else
                             "unique_users, unique_products")
                    cur.execute(f"SELECT TOP (0) slot_day, {key}, observations, {metrics}, generation FROM bigdata.{table}")
                cur.execute("SELECT TOP (0) slot_day, slot_end_utc, product_id, user_id, device_id FROM bigdata.poll_fact")
                cur.execute("SELECT TOP (0) slot_day, generation FROM bigdata.dirty_day")
                cur.execute("SELECT TOP (0) slot_day, generation FROM bigdata.day_generation")
            return {"sql_server":"connected_test","sources":"not_verified","production_enabled":False}
        except Exception:
            return {"sql_server":"unavailable","sources":"not_verified","production_enabled":False}

    def dimension_page(self, *, dimension, start, end, offset=0, limit=100, product_id=None, user_id=None, device_id=None,page_revision=None,window_revision=None):
        if dimension not in DIMENSIONS:
            raise ValueError("invalid dimension")
        if type(start) is not date or type(end) is not date or not 1<=(end-start).days<=366:
            raise ValueError("invalid range")
        if type(offset) is not int or not 0<=offset<=100000 or type(limit) is not int or not 1<=limit<=1000:
            raise ValueError("invalid page")
        ids={k:_normalize_filter(v) for k,v in {"product_id":product_id,"user_id":user_id,"device_id":device_id}.items()}
        if page_revision is not None and (type(page_revision) is not str or not re.fullmatch(r"[0-9a-f]{64}",page_revision)):
            raise ValueError("invalid page revision")
        if window_revision is not None and (type(window_revision) is not str or not re.fullmatch(r"[0-9a-f]{64}",window_revision)):
            raise ValueError("invalid window revision")
        if offset and page_revision is None:
            raise ValueError("page revision required")
        if any(value is not None and name != DIMENSIONS[dimension][1] for name,value in ids.items()):
            return self._filtered_page(dimension,start,end,offset,limit,ids,page_revision,window_revision)
        table,key=DIMENSIONS[dimension]
        clauses=["p.slot_day>=?", "p.slot_day<?", "NOT EXISTS (SELECT 1 FROM bigdata.dirty_day d WHERE d.slot_day=p.slot_day)",
                 "EXISTS (SELECT 1 FROM bigdata.day_generation g WHERE g.slot_day=p.slot_day AND g.generation=p.generation)"]
        params=[start,end]
        _add_filter(clauses,params,f"p.{key}",ids[key])
        metrics=("observations,unique_users,peak_users" if dimension=="programs" else "observations,unique_products,unique_devices" if dimension=="users" else "observations,unique_users,unique_products")
        query=(f"SELECT p.slot_day,p.{key},p.{metrics.replace(',', ',p.')},p.generation "
               f"FROM bigdata.{table} p WHERE "+" AND ".join(clauses)+f" ORDER BY p.slot_day,p.{key} OFFSET ? ROWS FETCH NEXT ? ROWS ONLY")
        return self._checked_page(query,params,dimension,start,end,offset,limit,ids,page_revision,window_revision,metrics.split(","))

    def _checked_page(self,query,params,dimension,start,end,offset,limit,ids,page_revision,window_revision,metrics):
        _,key=DIMENSIONS[dimension]
        with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
            self._verify(cur)
            before=_generation_manifest(cur,start,end)
            revision=_page_revision(self._database,dimension,start,end,limit,ids,before)
            window=_page_revision(self._database,"window",start,end,0,{},before)
            if window_revision is not None and window_revision!=window:
                raise PageRevisionChanged("test window generation changed")
            if page_revision is not None and page_revision!=revision:
                raise PageRevisionChanged("test report generation changed")
            cur.execute(query,*params,offset,limit+1)
            rows=cur.fetchall()
            items=_daily_items(rows,dimension=dimension,key=key,metrics=metrics,start=start,end=end,limit=limit,expected_id=ids[key])
            # Validate every row including lookahead against the full window.
            for row in rows:
                if before.get(row[0])!=(row[-1],None):
                    raise PageRevisionChanged("test report row generation changed")
            after=_generation_manifest(cur,start,end)
            if before!=after:
                raise PageRevisionChanged("test report generation changed during read")
        return {"data_mode":"test_database","dimension":dimension,"offset":offset,"limit":limit,
                "page_revision":revision,"window_revision":window,"has_more":len(rows)>limit,"items":items}

    def _filtered_page(self, dimension, start, end, offset, limit, ids, page_revision, window_revision):
        # Filter facts BEFORE calculating distinct counts and concurrent peaks.
        _, key = DIMENSIONS[dimension]
        clauses = ["f.slot_day>=?", "f.slot_day<?",
                   "NOT EXISTS (SELECT 1 FROM bigdata.dirty_day d WHERE d.slot_day=f.slot_day)"]
        params = [start,end]
        for name,value in ids.items():
            _add_filter(clauses,params,f"f.{name}",value)
        base = ("WITH filtered AS (SELECT f.slot_day,f.slot_end_utc,f.product_id,f.user_id,f.device_id "
                "FROM bigdata.poll_fact f WHERE "+" AND ".join(clauses)+")")
        if dimension == "programs":
            metrics = ("observations","unique_users","peak_users")
            base += (", counts AS (SELECT slot_day,product_id,COUNT_BIG(*) observations,"
                     "COUNT_BIG(DISTINCT user_id) unique_users FROM filtered GROUP BY slot_day,product_id),"
                     " slots AS (SELECT slot_day,product_id,slot_end_utc,COUNT_BIG(DISTINCT user_id) n"
                     " FROM filtered GROUP BY slot_day,product_id,slot_end_utc),"
                     " peaks AS (SELECT slot_day,product_id,MAX(n) peak_users FROM slots GROUP BY slot_day,product_id)")
            select = ("SELECT c.slot_day,c.product_id,c.observations,c.unique_users,p.peak_users,g.generation "
                      "FROM counts c JOIN peaks p ON p.slot_day=c.slot_day AND p.product_id=c.product_id "
                      "JOIN bigdata.day_generation g ON g.slot_day=c.slot_day ORDER BY c.slot_day,c.product_id")
        else:
            distinct = ("product_id","device_id") if dimension == "users" else ("user_id","product_id")
            metrics = ("observations",*("unique_"+x.removesuffix("_id")+"s" for x in distinct))
            select = (f"SELECT f.slot_day,f.{key},COUNT_BIG(*),COUNT_BIG(DISTINCT f.{distinct[0]}),"
                      f"COUNT_BIG(DISTINCT f.{distinct[1]}),g.generation FROM filtered f "
                      f"JOIN bigdata.day_generation g ON g.slot_day=f.slot_day GROUP BY f.slot_day,f.{key},g.generation "
                      f"ORDER BY f.slot_day,f.{key}")
        return self._checked_page(base+" "+select+" OFFSET ? ROWS FETCH NEXT ? ROWS ONLY",params,dimension,start,end,offset,limit,ids,page_revision,window_revision,metrics)

    def catalog_page(self, *, dimension, start, end, offset=0, limit=100, page_revision=None,window_revision=None):
        """Observed SQL identities only; never infer names from fixture IDs."""
        if dimension not in DIMENSIONS:
            raise ValueError("invalid dimension")
        if type(start) is not date or type(end) is not date or not 1 <= (end-start).days <= 366:
            raise ValueError("invalid range")
        if type(offset) is not int or not 0 <= offset <= 100000 or type(limit) is not int or not 1 <= limit <= 1000:
            raise ValueError("invalid page")
        if page_revision is not None and (type(page_revision) is not str or not re.fullmatch(r"[0-9a-f]{64}",page_revision)):
            raise ValueError("invalid page revision")
        if window_revision is not None and (type(window_revision) is not str or not re.fullmatch(r"[0-9a-f]{64}",window_revision)):
            raise ValueError("invalid window revision")
        if offset and page_revision is None:
            raise ValueError("page revision required")
        _, key = DIMENSIONS[dimension]
        # Use the same eligible days as daily reports. Distinct identities
        # are not an authoritative catalogue or evidence of historical absence.
        # Keep one deterministic clean-day witness per observed identity;
        # validate generation for all returned rows including lookahead.
        query = (f"WITH observed AS (SELECT f.{key}, MIN(f.slot_day) AS witness_day FROM bigdata.poll_fact f "
                 "WHERE f.slot_day>=? AND f.slot_day<? "
                 "AND EXISTS (SELECT 1 FROM bigdata.day_generation g WHERE g.slot_day=f.slot_day) "
                 "AND NOT EXISTS (SELECT 1 FROM bigdata.dirty_day d WHERE d.slot_day=f.slot_day) "
                 f"GROUP BY f.{key}) "
                 f"SELECT o.{key},o.witness_day,g.generation FROM observed o "
                 "JOIN bigdata.day_generation g ON g.slot_day=o.witness_day "
                 f"ORDER BY o.{key} OFFSET ? ROWS FETCH NEXT ? ROWS ONLY")
        with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
            self._verify(cur)
            before=_generation_manifest(cur,start,end)
            # Separate namespace prevents a daily-page token being used for a catalogue.
            revision=_page_revision(self._database,"catalog:"+dimension,start,end,limit,{},before)
            window=_page_revision(self._database,"window",start,end,0,{},before)
            if window_revision is not None and window_revision!=window:
                raise PageRevisionChanged("test window generation changed")
            if page_revision is not None and page_revision!=revision:
                raise PageRevisionChanged("test catalog generation changed")
            cur.execute(query, start, end, offset, limit+1)
            rows = cur.fetchall()
            items=_catalog_items(rows,limit,before)
            after=_generation_manifest(cur,start,end)
            if before!=after:
                raise PageRevisionChanged("test catalog generation changed during read")
        return {"data_mode":"test_database","dimension":dimension,
                "identity_kind":"observed_sql_id","offset":offset,"limit":limit,
                "page_revision":revision,"window_revision":window,"has_more":len(rows)>limit,"items":items}

    def daily_page(self, *, start, end, offset=0, limit=100, page_revision=None,window_revision=None):
        result=self.dimension_page(dimension="programs",start=start,end=end,offset=offset,limit=limit,page_revision=page_revision,window_revision=window_revision)
        result.pop("dimension")
        return result

def odbc_connector(connection_string, *, timeout=5):
    if type(timeout) is not int or not 1<=timeout<=60:
        raise ValueError("invalid timeout")
    def connect():
        import pyodbc
        conn=pyodbc.connect(connection_string,timeout=timeout,autocommit=True)
        try: conn.timeout=timeout
        except Exception:
            conn.close();raise
        return conn
    return connect
