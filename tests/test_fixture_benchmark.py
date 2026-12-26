import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from fixture_benchmark import benchmark
class FixtureBenchmarkTests(unittest.TestCase):
    def test_deterministic_workload_counts(self):
        r=benchmark(count=103,hosts=10,batch_size=21)
        self.assertEqual((r["events"],r["known"],r["unknown"],r["zero"]),(103,96,7,1))
        self.assertEqual(r["sql_api_ui_concurrency_slo"],"NOT RUN")
        self.assertEqual(r["data_mode"],"fixture")
        self.assertGreaterEqual(r["batch_mean_ms_per_row_p95"],r["batch_mean_ms_per_row_p50"])
    def test_bounds(self):
        for params in (dict(count=100001,hosts=10,batch_size=10),dict(count=1,hosts=2,batch_size=1),dict(count=1,hosts=1,batch_size=0)):
            with self.assertRaises(ValueError):benchmark(**params)
