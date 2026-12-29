"""Loopback-only candidate UI and health server; no production data routes."""
import json
import os
import hmac
from datetime import date
from .enterprise_sql import SqlServerReadAdapter, odbc_connector, PageRevisionChanged, DIMENSIONS
import re
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from .audit import UI_EVENTS

ASSET=re.compile(r"[A-Za-z0-9_-]+\.(?:html|mjs|js|css|json)\Z")
MIME={"html":"text/html; charset=utf-8","mjs":"text/javascript; charset=utf-8","js":"text/javascript; charset=utf-8","css":"text/css; charset=utf-8","json":"application/json"}
def _public_local_profile(get_status):
    """Allowlist the optional local candidate health annotation, never map values."""
    blocked={"status":"BLOCKED","revision":0,"sources":{
        d:{"mapping_configured":False,"odbc_configured":False} for d in ("programs","utilities")}}
    try:
        raw=get_status()
        status,revision=raw["status"],raw["revision"]
        if (status not in ("PASS","NOT RUN","BLOCKED") or type(revision) is not int
            or not (1<=revision<=100 if status=="PASS" else revision==0)):
            return blocked
        sources={}
        for d in ("programs","utilities"):
            item=raw["sources"][d]
            if (type(item["mapping_configured"]) is not bool or type(item["odbc_configured"]) is not bool
                or item["mapping_configured"]!=(status=="PASS")):
                return blocked
            sources[d]={"mapping_configured":item["mapping_configured"],"odbc_configured":item["odbc_configured"]}
        return {"status":status,"revision":revision,"sources":sources}
    except Exception:
        return blocked

def make_handler(adapter=None,web_root=None,*,test_token=None,audit=None,local_profile_status=None):
    root=Path(web_root or Path(__file__).resolve().parents[2]/"web").resolve()
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            # Default BaseHTTPRequestHandler writes raw request targets to stderr.
            # Never record URLs, queries, headers, tokens or raw error text.
            return
        def send_response(self, code, message=None):
            if audit is not None:
                route=getattr(self,"path","").split("?",1)[0]
                event={"/api/v1/enterprise/daily":"report_read","/api/v1/enterprise/catalog":"catalog_read"}.get(route)
                if event:
                    audit.record(event,result="success" if code==200 else "denied" if 400<=code<500 else "error")
                elif code>=400:
                    audit.record("request_rejected",result="denied" if code<500 else "error")
            super().send_response(code,message)
        def do_POST(self):
            expected=f"127.0.0.1:{self.server.server_port}"
            if (self.path!="/api/v1/enterprise/audit" or self.headers.get_all("Host",[])!=[expected]
                or self.headers.get_all("Origin",[])!=["http://"+expected]):
                self.send_error(403); return
            lengths=self.headers.get_all("Content-Length",[])
            if (self.headers.get_all("Content-Type",[])!=["application/json"] or self.headers.get_all("Transfer-Encoding",[])
                or len(lengths)!=1 or not re.fullmatch(r"[0-9]{1,3}",lengths[0]) or not 1<=int(lengths[0])<=256):
                self.send_error(400); return
            if audit is None:
                self.send_error(503); return
            try:
                self.connection.settimeout(3)
                value=json.loads(self.rfile.read(int(lengths[0])))
                if not isinstance(value,dict) or set(value)!={"event"} or not isinstance(value["event"],str) or value["event"] not in UI_EVENTS:
                    raise ValueError("invalid event")
            except (ValueError,UnicodeError,OSError):
                self.send_error(400); return
            if not audit.record(value["event"],origin="client"):
                self.send_error(503); return
            self.send_body(b'{"status":"accepted"}',"application/json")
        def send_body(self,body,content_type):
            self.send_response(200)
            self.send_header("Content-Type",content_type)
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def do_GET(self):
            if self.headers.get_all("Host", []) != [f"127.0.0.1:{self.server.server_port}"]:
                self.send_error(403)
                return
            if self.path=="/api/v1/enterprise/audit/status":
                data=audit.status() if audit is not None else {"enabled":False,"healthy":False,"identity":"unverified_local"}
                self.send_body(json.dumps(data).encode("utf-8"),"application/json")
                return
            if self.path=="/api/v1/enterprise/health":
                data=adapter.health() if adapter else {"sql_server":"not_connected","sources":"not_verified","production_enabled":False}
                if local_profile_status is not None:
                    data={**data,"local_mapping":_public_local_profile(local_profile_status)}
                self.send_body(json.dumps(data).encode("utf-8"),"application/json")
                return
            try:
                target=urlsplit(self.path)
                if target.scheme or target.netloc or target.fragment:
                    raise ValueError("invalid request target")
            except ValueError:
                self.send_error(400)
                return
            route=target.path
            if route in ("/api/v1/enterprise/daily","/api/v1/enterprise/catalog"):
                supplied=self.headers.get_all("Authorization", [])
                if not test_token or len(supplied)!=1 or not hmac.compare_digest(supplied[0].encode(),("Bearer "+test_token).encode()):
                    self.send_error(403)
                    return
                if adapter is None:
                    self.send_error(503)
                    return
                try:
                    q=parse_qs(target.query,strict_parsing=True,keep_blank_values=True,max_num_fields=10,errors="strict")
                    permitted={"start","end","offset","limit","dimension","product_id","user_id","device_id","page_revision","window_revision"}
                    if not {"start","end","offset","limit"}.issubset(q) or set(q)-permitted or any(len(v)!=1 or not v[0] for v in q.values()):
                        raise ValueError("invalid parameters")
                    window=q.get("window_revision",[None])[0]
                    if window is not None and not re.fullmatch(r"[0-9a-f]{64}",window):
                        raise ValueError("invalid window revision")
                    dimension=q.get("dimension",["programs"])[0]
                    if dimension not in DIMENSIONS:
                        raise ValueError("invalid dimension")
                    if any(not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}",q[k][0]) for k in ("start","end")):
                        raise ValueError("invalid date syntax")
                    start,end=(date.fromisoformat(q[k][0]) for k in ("start","end"))
                    if not 1<=(end-start).days<=366:
                        raise ValueError("invalid date range")
                    def page_integer(name,minimum,maximum):
                        value=q[name][0]
                        if not re.fullmatch(r"0|[1-9][0-9]{0,5}",value) or not minimum<=int(value)<=maximum:
                            raise ValueError("invalid page bound")
                        return int(value)
                    offset=page_integer("offset",0,100000)
                    limit=page_integer("limit",1,1000)
                    if route.endswith("/catalog"):
                        if set(q)-{"start","end","offset","limit","dimension","page_revision","window_revision"}:
                            raise ValueError("invalid catalog parameters")
                        revision=q.get("page_revision",[None])[0]
                        if (revision is not None and not re.fullmatch(r"[0-9a-f]{64}",revision)) or (offset>0 and revision is None):
                            raise ValueError("invalid page revision")
                        result=adapter.catalog_page(dimension=dimension,start=start,end=end,offset=offset,limit=limit,page_revision=revision,**({"window_revision":window} if window is not None else {}))
                        self.send_body(json.dumps(result).encode("utf-8"),"application/json")
                        return
                    def parse_ids(raw):
                        values=raw.split(",")
                        if not 1<=len(values)<=100 or any(not re.fullmatch(r"[0-9]{1,10}",v) or not 1<=int(v)<=2147483647 for v in values):
                            raise ValueError("invalid dimension IDs")
                        parsed=sorted(set(map(int,values)))
                        return parsed[0] if len(parsed)==1 else parsed
                    filters={k:parse_ids(q[k][0]) if k in q else None for k in ("product_id","user_id","device_id")}
                    revision=q.get("page_revision",[None])[0]
                    if (revision is not None and not re.fullmatch(r"[0-9a-f]{64}",revision)) or (offset>0 and revision is None):
                        raise ValueError("invalid page revision")
                    result=adapter.dimension_page(dimension=dimension,start=start,end=end,offset=offset,limit=limit,page_revision=revision,**filters,**({"window_revision":window} if window is not None else {}))
                except PageRevisionChanged:
                    self.send_error(409)
                    return
                except ValueError:
                    self.send_error(400)
                    return
                except Exception:
                    self.send_error(503)
                    return
                self.send_body(json.dumps(result).encode("utf-8"),"application/json")
                return
            name=route.removeprefix("/") or "index.html"
            if not ASSET.fullmatch(name) or ".test." in name:
                self.send_error(404)
                return
            path=root/name
            if path.is_symlink() or not path.is_file():
                self.send_error(404)
                return
            self.send_body(path.read_bytes(),MIME[path.suffix[1:]])
    return Handler

def serve(adapter=None,port=8788,web_root=None,*,test_token=None,audit=None,local_profile_status=None):
    if type(port) is not int or not 1024<=port<=65535:
        raise ValueError("invalid port")
    with ThreadingHTTPServer(("127.0.0.1",port),make_handler(adapter,web_root,test_token=test_token,audit=audit,local_profile_status=local_profile_status)) as server:
        if audit is not None: audit.record("server_start")
        try: server.serve_forever()
        finally:
            if audit is not None: audit.record("server_stop")

if __name__=="__main__":
    connection=os.environ.get("DASHSPEC_TEST_ODBC")
    database=os.environ.get("DASHSPEC_TEST_DATABASE")
    token=os.environ.get("DASHSPEC_TEST_TOKEN")
    if connection or database or token:
        if not connection or not database or not token or len(token)<32:
            raise SystemExit("Incomplete test configuration")
        serve(SqlServerReadAdapter(odbc_connector(connection),approved_test_database=database),test_token=token)
    else:
        serve()
