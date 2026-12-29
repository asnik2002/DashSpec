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
        self.roles = [0]*14
        self.server_permissions = [("CONNECT SQL",),("VIEW ANY DATABASE",)]
    def cursor(self): return self
    def execute(self, sql, *args): self.calls.append((sql, args))
    def fetchone(self): return (self.db, *self.roles)
    def fetchall(self):
        if "'SERVER'" in self.calls[-1][0]: return self.server_permissions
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
        self.assertEqual(len(u.calls), 4)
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

    def test_server_permissions_and_ambiguous_roles_fail_closed(self):
        def run(m):
            return preflight(mapping(), {"DASHSPEC_PROGRAMS_ODBC":"p"}, lambda s,timeout:lambda:m)["sources"]["programs"]
        for role_value in (None,1,-1,False):
            m=Mock("programs");m.roles[-1]=role_value
            self.assertEqual(run(m),{"status":"BLOCKED","stage":"database_identity"})
            self.assertEqual(len(m.calls),1)
        for permissions in ([],[("CONNECT SQL",),("ALTER ANY LOGIN",)],[("CONNECT SQL",),("IMPERSONATE ANY LOGIN",)],[("CONNECT SQL",),("CONTROL SERVER",)]):
            m=Mock("programs");m.server_permissions=permissions
            self.assertEqual(run(m),{"status":"BLOCKED","stage":"server_permissions"})
            self.assertEqual(len(m.calls),2)
            self.assertEqual(m.closed,2)
        m=Mock("programs")
        self.assertEqual(run(m)["status"],"PASS")
        self.assertTrue(all(sql.startswith("SELECT ") for sql,args in m.calls))
