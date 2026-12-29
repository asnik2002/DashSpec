"""Bounded local candidate journal. No authenticated users or production audit claim."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import secrets
from threading import Lock
import time

UI_EVENTS = frozenset({"navigation", "filter_change", "settings_open", "settings_change",
                       "export_request", "voice_command", "help_open"})
SERVER_EVENTS = frozenset({"server_start", "server_stop", "report_read", "catalog_read",
                           "request_rejected", "audit_rejected"})
EVENTS = UI_EVENTS | SERVER_EVENTS
MAX_BYTES = 4 * 1024 * 1024

class AuditJournal:
    def __init__(self, directory, *, max_bytes=MAX_BYTES):
        if type(max_bytes) is not int or not 256 <= max_bytes <= MAX_BYTES:
            raise ValueError("invalid audit bound")
        self.directory = Path(directory)
        self.directory.mkdir(exist_ok=True, mode=0o700)
        if self.directory.is_symlink() or getattr(self.directory,"is_junction",lambda:False)() or not self.directory.is_dir():
            raise ValueError("invalid audit directory")
        self.path = self.directory/"events.jsonl"
        self.lock_path = self.directory/"writer.lock"
        # Prevent multiple candidate servers from writing/rotating the same journal.
        # After a crash the operator must verify no writer remains before removing this marker.
        fd=os.open(self.lock_path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        os.close(fd)
        self.closed=False
        self.max_bytes = max_bytes
        self.session = secrets.token_hex(12)
        self.lock = Lock()
        self.healthy = True
        self.count = 0
        self.window = time.monotonic()
        self.ui_count = 0

    def close(self):
        with self.lock:
            if not self.closed:
                self.closed=True
                self.lock_path.unlink(missing_ok=True)
    def status(self):
        with self.lock:
            return {"enabled":True,"healthy":self.healthy,"events_written_this_run":self.count,
                    "identity":"unverified_local","max_bytes":self.max_bytes}

    def record(self, event, *, result="observed", origin="server"):
        if event not in EVENTS or origin not in {"server","client"} or result not in {"observed","success","denied","error"}:
            return False
        if (origin=="client") != (event in UI_EVENTS):
            return False
        with self.lock:
            if self.closed:return False
            if origin=="client":
                now=time.monotonic()
                if now-self.window>=60:
                    self.window=now; self.ui_count=0
                if self.ui_count>=120:
                    return False
                self.ui_count+=1
            record={"time_utc":datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
                    "session":self.session,"event":event,"result":result,"origin":origin,
                    "identity":"unverified_local"}
            data=(json.dumps(record,separators=(",",":"),ensure_ascii=True)+"\n").encode("ascii")
            try:
                if self.path.is_symlink() or (self.path.exists() and not self.path.is_file()):
                    raise OSError("invalid audit file")
                flags=os.O_WRONLY|os.O_APPEND|os.O_CREAT|getattr(os,"O_NOFOLLOW",0)|getattr(os,"O_BINARY",0)
                fd=os.open(self.path,flags,0o600)
                try:
                    if os.fstat(fd).st_size+len(data)>self.max_bytes:
                        raise OSError("audit bound")
                    if os.write(fd,data)!=len(data):
                        raise OSError("short audit write")
                    os.fsync(fd)
                finally:
                    os.close(fd)
                self.count+=1; self.healthy=True
                return True
            except OSError:
                self.healthy=False
                return False
