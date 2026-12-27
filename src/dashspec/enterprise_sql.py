"""Read-only SQL Server test adapter; no production authorization implied."""
from datetime import date
from contextlib import closing

DIMENSIONS = {"programs": ("daily_product", "product_id"), "users": ("daily_user", "user_id"), "computers": ("daily_device", "device_id")}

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
                for table,key in DIMENSIONS.values():
                    cur.execute(f"SELECT TOP (0) slot_day, {key}, generation FROM bigdata.{table}")
                cur.execute("SELECT TOP (0) slot_day FROM bigdata.dirty_day")
            return {"sql_server":"connected_test","sources":"not_verified","production_enabled":False}
        except Exception:
            return {"sql_server":"unavailable","sources":"not_verified","production_enabled":False}

    def dimension_page(self, *, dimension, start, end, offset=0, limit=100, product_id=None, user_id=None, device_id=None):
        if dimension not in DIMENSIONS:
            raise ValueError("invalid dimension")
        if type(start) is not date or type(end) is not date or not 1<=(end-start).days<=366:
            raise ValueError("invalid range")
        if type(offset) is not int or not 0<=offset<=100000 or type(limit) is not int or not 1<=limit<=1000:
            raise ValueError("invalid page")
        ids={"product_id":product_id,"user_id":user_id,"device_id":device_id}
        if any(value is not None and (type(value) is not int or not 1<=value<=2147483647) for value in ids.values()):
            raise ValueError("invalid filter")
        if any(value is not None and name != DIMENSIONS[dimension][1] for name,value in ids.items()):
            return self._filtered_page(dimension,start,end,offset,limit,ids)
        table,key=DIMENSIONS[dimension]
        clauses=["p.slot_day>=?", "p.slot_day<?", "NOT EXISTS (SELECT 1 FROM bigdata.dirty_day d WHERE d.slot_day=p.slot_day)"]
        params=[start,end]
        if ids[key] is not None:
            clauses.append(f"p.{key}=?");params.append(ids[key])
        metrics=("observations,unique_users,peak_users" if dimension=="programs" else "observations,unique_products,unique_devices" if dimension=="users" else "observations,unique_users,unique_products")
        query=(f"SELECT p.slot_day,p.{key},p.{metrics.replace(',', ',p.')},p.generation "
               f"FROM bigdata.{table} p WHERE "+" AND ".join(clauses)+f" ORDER BY p.slot_day,p.{key} OFFSET ? ROWS FETCH NEXT ? ROWS ONLY")
        with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
            self._verify(cur)
            cur.execute(query,*params,offset,limit+1)
            rows=cur.fetchall()
        fields=("slot_day",key,*metrics.split(','),"generation")
        return {"data_mode":"test_database","dimension":dimension,"offset":offset,"limit":limit,"has_more":len(rows)>limit,
                "items":[dict(zip(fields,(r[0].isoformat(),*r[1:]))) for r in rows[:limit]]}

    def _filtered_page(self, dimension, start, end, offset, limit, ids):
        # Filter facts BEFORE calculating distinct counts and concurrent peaks.
        _, key = DIMENSIONS[dimension]
        clauses = ["f.slot_day>=?", "f.slot_day<?",
                   "NOT EXISTS (SELECT 1 FROM bigdata.dirty_day d WHERE d.slot_day=f.slot_day)"]
        params = [start,end]
        for name,value in ids.items():
            if value is not None:
                clauses.append(f"f.{name}=?")
                params.append(value)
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
        with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
            self._verify(cur)
            cur.execute(base+" "+select+" OFFSET ? ROWS FETCH NEXT ? ROWS ONLY",*params,offset,limit+1)
            rows=cur.fetchall()
        fields=("slot_day",key,*metrics,"generation")
        return {"data_mode":"test_database","dimension":dimension,"offset":offset,"limit":limit,
                "has_more":len(rows)>limit,"items":[dict(zip(fields,(r[0].isoformat(),*r[1:]))) for r in rows[:limit]]}

    def catalog_page(self, *, dimension, start, end, offset=0, limit=100):
        """Observed SQL identities only; never infer names from fixture IDs."""
        if dimension not in DIMENSIONS:
            raise ValueError("invalid dimension")
        if type(start) is not date or type(end) is not date or not 1 <= (end-start).days <= 366:
            raise ValueError("invalid range")
        if type(offset) is not int or not 0 <= offset <= 100000 or type(limit) is not int or not 1 <= limit <= 1000:
            raise ValueError("invalid page")
        _, key = DIMENSIONS[dimension]
        query = (f"SELECT DISTINCT {key} FROM bigdata.poll_fact "
                 f"WHERE slot_day>=? AND slot_day<? ORDER BY {key} "
                 "OFFSET ? ROWS FETCH NEXT ? ROWS ONLY")
        with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
            self._verify(cur)
            cur.execute(query, start, end, offset, limit+1)
            rows = cur.fetchall()
        return {"data_mode":"test_database","dimension":dimension,
                "identity_kind":"observed_sql_id","offset":offset,"limit":limit,
                "has_more":len(rows)>limit,"items":[{"id":r[0]} for r in rows[:limit]]}

    def daily_page(self, *, start, end, offset=0, limit=100):
        result=self.dimension_page(dimension="programs",start=start,end=end,offset=offset,limit=limit)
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
