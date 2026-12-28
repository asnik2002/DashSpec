import unittest
from dashspec.pilot_preflight import preflight, validate_mapping

def mapping():
    return {d: {"database": d, "schema": "dbo", "object": "ApprovedView",
                "columns": {k: k for k in ["record_id", "event_time", "user", "device",
                                          "product" if d == "programs" else "utility"]}}
            for d in ("programs", "utilities")}

class Mock:
    def __init__(self, db, writable=False):
        self.db, self.writable, self.calls, self.closed = db, writable, [], 0
        self.description = [None]*5
    def cursor(self): return self
    def execute(self, sql, *args): self.calls.append((sql, args))
    def fetchone(self): return (self.db, 0, 0, 0, 0, 0)
    def fetchall(self):
        return [("SELECT",), ("CONNECT",)] if "DATABASE" in self.calls[-1][0] else [("SELECT",), *([("UPDATE",)] if self.writable else [])]
    def close(self): self.closed += 1

class PilotTest(unittest.TestCase):
    def test_independent_probes(self):
        p, u = Mock("programs"), Mock("utilities", True)
        result = preflight(mapping(), {"DASHSPEC_PROGRAMS_ODBC": "p", "DASHSPEC_UTILITIES_ODBC": "u"},
                           lambda s, timeout: lambda: {"p": p, "u": u}[s])
        self.assertEqual(result["sources"]["programs"]["status"], "PASS")
        self.assertEqual(result["sources"]["utilities"]["stage"], "object_permissions")
        self.assertTrue(p.calls[-1][0].startswith("SELECT TOP (0)"))
        self.assertEqual(len(u.calls), 3)
        self.assertEqual(p.closed, 2)
        self.assertFalse(result["production_ready"])
    def test_no_config_and_invalid_mapping(self):
        self.assertTrue(all(x["status"] == "NOT RUN" for x in preflight(mapping(), {})["sources"].values()))
        m = mapping(); m["utilities"]["object"] = "view; DROP"
        with self.assertRaises(ValueError): validate_mapping(m)
    def test_wrong_database_and_no_error_leak(self):
        m = Mock("wrong")
        result = preflight(mapping(), {"DASHSPEC_PROGRAMS_ODBC": "p"}, lambda s, timeout: lambda:m)
        self.assertEqual(result["sources"]["programs"]["stage"], "database_identity")
        self.assertEqual(len(m.calls), 1)
