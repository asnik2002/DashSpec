"""Loopback-only candidate health HTTP API; no production data routes."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

def make_handler(adapter=None):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path!="/api/v1/enterprise/health":
                self.send_error(404)
                return
            # Reject browser DNS rebinding / foreign Host.
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                self.send_error(403)
                return
            data=adapter.health() if adapter else {"sql_server":"not_connected","sources":"not_verified","production_enabled":False}
            body=json.dumps(data).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type","application/json")
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    return Handler

def serve(adapter=None,port=8788):
    if type(port) is not int or not 1024<=port<=65535:
        raise ValueError("invalid port")
    with ThreadingHTTPServer(("127.0.0.1",port),make_handler(adapter)) as server:
        server.serve_forever()
