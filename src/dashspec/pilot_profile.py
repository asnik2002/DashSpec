"""Local candidate mapping revisions. No network, credentials or production data.

The SQLite file is *operator configuration*, not an analytics/source database.
Only complete, validated two-source maps are accepted; approvals aren't stored.
"""
from contextlib import closing, contextmanager
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat

from .pilot_preflight import validate_mapping, DOMAINS
from .pilot_wizard import validate_profile

MAX_MAPPING = 65536
MAX_REVISIONS = 100
MAX_STORE = 16 * 1024 * 1024
APP_ID = 0x44535046
SCHEMA = """CREATE TABLE profile_revision(
 revision INTEGER PRIMARY KEY CHECK(revision BETWEEN 1 AND 100),
 mapping TEXT NOT NULL,
 sha256 TEXT NOT NULL CHECK(length(sha256)=64)
)"""


class ProfileRevisionConflict(ValueError):
    def __init__(self, current_revision):
        super().__init__("profile revision conflict")
        self.current_revision=current_revision


def _unique(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError("duplicate JSON key")
        result[k] = v
    return result


def _validate(mapping):
    validate_profile(mapping)
    validate_mapping(mapping)
    # Existing pilot validators reject unknown keys; prohibit control chars
    # consistently across the two source names, including DEL.
    if any(ord(c) < 32 or ord(c) == 127 for d in DOMAINS for c in mapping[d]["database"]):
        raise ValueError("invalid database name")
    return mapping


def _encode(mapping):
    _validate(mapping)
    raw = json.dumps(mapping, ensure_ascii=True, sort_keys=True, separators=(",", ":"), allow_nan=False)
    if len(raw.encode("utf-8")) > MAX_MAPPING:
        raise ValueError("mapping limit")
    return raw


def _decode(raw):
    if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_MAPPING:
        raise ValueError("mapping limit")
    return _validate(json.loads(raw, object_pairs_hook=_unique))


def _digest(raw):
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _path(path, forbidden_root):
    p = Path(path).absolute()
    for a in (p, *p.parents):
        if a.is_symlink() or getattr(a, "is_junction", lambda: False)():
            raise ValueError("linked profile path")
    resolved = p.resolve()
    root = Path(forbidden_root).resolve()
    if resolved == root or root in resolved.parents or any((a/".git").exists() for a in resolved.parents):
        raise ValueError("private path outside package and Git required")
    if not resolved.parent.is_dir():
        raise ValueError("existing private parent required")
    return resolved


def read_mapping(path, forbidden_root):
    p = _path(path, forbidden_root)
    if not p.is_file() or p.stat().st_size > MAX_MAPPING:
        raise ValueError("invalid mapping file")
    with p.open("rb") as f:
        raw = f.read(MAX_MAPPING + 1)
    if len(raw) > MAX_MAPPING:
        raise ValueError("mapping limit")
    return _decode(raw.decode("utf-8"))


def _check_store(p):
    info = p.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_STORE:
        raise ValueError("invalid profile store")
    if os.name == "posix" and info.st_mode & 0o077:
        raise ValueError("private profile file permissions required")
    for suffix in ("-journal", "-wal", "-shm"):
        side = Path(str(p)+suffix)
        if side.is_symlink() or getattr(side, "is_junction", lambda: False)():
            raise ValueError("linked profile sidecar")


@contextmanager
def _open(path, forbidden_root, *, write=False, create=False):
    p = _path(path, forbidden_root)
    new = False
    if create:
        try:
            fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            pass
        else:
            os.close(fd)
            new = True
    _check_store(p)
    mode = "rw" if write else "ro"
    with closing(sqlite3.connect(p.as_uri()+"?mode="+mode, uri=True, timeout=3)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        if not write:
            db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        try:
            if new:
                db.execute(SCHEMA)
                db.execute("PRAGMA application_id="+str(APP_ID))
                db.execute("PRAGMA user_version=1")
            if (db.execute("PRAGMA application_id").fetchone()[0] != APP_ID
                or db.execute("PRAGMA user_version").fetchone()[0] != 1
                or db.execute("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").fetchall()
                   != [("table","profile_revision",SCHEMA)]):
                raise ValueError("unknown profile store format")
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise


def _rows(db):
    rows = db.execute("SELECT revision,mapping,sha256 FROM profile_revision ORDER BY revision LIMIT ?", (MAX_REVISIONS+1,)).fetchall()
    if len(rows) > MAX_REVISIONS:
        raise ValueError("profile revision cap")
    mappings = []
    for expected, (revision, raw, checksum) in enumerate(rows, 1):
        if revision != expected or _digest(raw) != checksum:
            raise ValueError("profile revision integrity")
        mappings.append(_decode(raw))
    return mappings


def _revision(value, minimum=0):
    if type(value) is not int or not minimum <= value <= MAX_REVISIONS:
        raise ValueError("invalid profile revision")
    return value


def _append(db, mappings, mapping, expected):
    if len(mappings) != _revision(expected):
        raise ProfileRevisionConflict(len(mappings))
    raw = _encode(mapping)
    if mappings and _encode(mappings[-1]) == raw:
        return len(mappings), False
    if len(mappings) >= MAX_REVISIONS:
        raise ValueError("profile history full")
    revision = len(mappings)+1
    db.execute("INSERT INTO profile_revision(revision,mapping,sha256) VALUES(?,?,?)", (revision,raw,_digest(raw)))
    return revision, True


def save_profile(path, mapping, *, expected_revision, forbidden_root):
    _encode(mapping)
    _revision(expected_revision)
    with _open(path, forbidden_root, write=True, create=expected_revision==0) as db:
        return _append(db,_rows(db),mapping,expected_revision)


def restore_profile(path, revision, *, expected_revision, forbidden_root):
    _revision(revision,1)
    with _open(path, forbidden_root, write=True) as db:
        mappings = _rows(db)
        if revision > len(mappings):
            raise ValueError("unknown historical revision")
        return _append(db,mappings,mappings[revision-1],expected_revision)


def load_profile(path, forbidden_root):
    with _open(path, forbidden_root) as db:
        mappings = _rows(db)
        if not mappings:
            raise ValueError("empty profile store")
        return len(mappings), mappings[-1]


def profile_status(path, forbidden_root, env=None):
    env = os.environ if env is None else env
    status = {"status":"NOT RUN","revision":0,"scope":"local_mapping_only",
              "sql_access":"NOT RUN","production_ready":False,
              "sources":{d:{"mapping_configured":False,"odbc_configured":bool(env.get("DASHSPEC_"+d.upper()+"_ODBC"))} for d in DOMAINS}}
    p = _path(path, forbidden_root)
    if not p.exists():
        return status
    try:
        revision,_ = load_profile(p, forbidden_root)
    except (OSError,ValueError,sqlite3.Error,TypeError,AttributeError):
        status["status"]="BLOCKED"
        return status
    status.update(status="PASS",revision=revision)
    for d in DOMAINS:
        status["sources"][d]["mapping_configured"]=True
    return status
