"""Loopback-only candidate UI and health server; no production data routes."""
import json
import re
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

ASSET=re.compile(r"[A-Za-z0-9_-]+\.(?:html|mjs|js|css|json)\Z")
MIME={"html":"text/html; charset=utf-8","mjs":"text/javascript; charset=utf-8","js":"text/javascript; charset=utf-8","css":"text/css; charset=utf-8","json":"application/json"}
def make_handler(adapter=None,web_root=None):
    root=Path(web_root or Path(__file__).resolve().parents[2]/"web").resolve()
    class Handler(BaseHTTPRequestHandler):
        def send_body(self,body,content_type):
            self.send_response(200)
            self.send_header("Content-Type",content_type)
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def do_GET(self):
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                self.send_error(403)
                return
            if self.path=="/api/v1/enterprise/health":
                data=adapter.health() if adapter else {"sql_server":"not_connected","sources":"not_verified","production_enabled":False}
                self.send_body(json.dumps(data).encode("utf-8"),"application/json")
                return
            name=urlsplit(self.path).path.removeprefix("/") or "index.html"
            if not ASSET.fullmatch(name) or ".test." in name:
                self.send_error(404)
                return
            path=root/name
            if path.is_symlink() or not path.is_file():
                self.send_error(404)
                return
            self.send_body(path.read_bytes(),MIME[path.suffix[1:]])
    return Handler

def serve(adapter=None,port=8788,web_root=None):
    if type(port) is not int or not 1024<=port<=65535:
        raise ValueError("invalid port")
    with ThreadingHTTPServer(("127.0.0.1",port),make_handler(adapter,web_root)) as server:
        server.serve_forever()

if __name__=="__main__":
    serve()
