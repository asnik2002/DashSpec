"""Read-only SQL Server candidate adapter. No production authorization implied."""
from datetime import date
from contextlib import closing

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
                cur.execute("SELECT TOP (0) slot_day, product_id, generation FROM bigdata.daily_product")
                cur.execute("SELECT TOP (0) slot_day FROM bigdata.dirty_day")
            return {"sql_server":"connected_test","sources":"not_verified","production_enabled":False}
        except Exception:
            return {"sql_server":"unavailable","sources":"not_verified","production_enabled":False}

    def daily_page(self, *, start, end, offset=0, limit=100):
        """Test DB only, whole-database scope; never expose via production HTTP."""
        if type(start) is not date or type(end) is not date or not 1<=(end-start).days<=366:
            raise ValueError("invalid range")
        if type(offset) is not int or not 0<=offset<=100000 or type(limit) is not int or not 1<=limit<=1000:
            raise ValueError("invalid page")
        with closing(self._connect()) as conn, closing(conn.cursor()) as cur:
            self._verify(cur)
            cur.execute("""SELECT p.slot_day,p.product_id,p.observations,p.unique_users,p.peak_users,p.generation
FROM bigdata.daily_product p
WHERE p.slot_day>=? AND p.slot_day<? AND NOT EXISTS
(SELECT 1 FROM bigdata.dirty_day d WHERE d.slot_day=p.slot_day)
ORDER BY p.slot_day,p.product_id OFFSET ? ROWS FETCH NEXT ? ROWS ONLY""",start,end,offset,limit+1)
            rows=cur.fetchall()
        fields=("slot_day","product_id","observations","unique_users","peak_users","generation")
        return {"data_mode":"test_database","offset":offset,"limit":limit,"has_more":len(rows)>limit,
                "items":[dict(zip(fields,(r[0].isoformat(),*r[1:]))) for r in rows[:limit]]}

def odbc_connector(connection_string, *, timeout=5):
    """Optional pyodbc dependency; credentials supplied by trusted local caller."""
    if type(timeout) is not int or not 1<=timeout<=60:
        raise ValueError("invalid timeout")
    def connect():
        import pyodbc
        conn=pyodbc.connect(connection_string,timeout=timeout,autocommit=True)
        try:
            conn.timeout=timeout
        except Exception:
            conn.close()
            raise
        return conn
    return connect
