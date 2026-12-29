"""T35 bounded CPU-only synthetic benchmark; no DB, network, persistence or SLO claim."""
import argparse
from datetime import datetime,timedelta,timezone
from pathlib import Path
from time import perf_counter
import json
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from dashspec.source_adapters import normalize_poll
from dashspec.metrics import sample_percentiles

def benchmark(*,count,hosts,batch_size):
    if any(type(v) is not int for v in (count,hosts,batch_size)) or not 1<=count<=100_000 or not 1<=hosts<=min(count,20_000) or not 1<=batch_size<=10_000:
        raise ValueError("bounded synthetic workload required")
    base=datetime(2026,12,25,tzinfo=timezone.utc)
    received=base+timedelta(days=366)
    values=[];sample_durations=[];zero=unknown=0
    started=perf_counter()
    for offset in range(0,count,batch_size):
        before=perf_counter();n=min(batch_size,count-offset)
        for i in range(offset,offset+n):
            host=i%hosts;stamp=base+timedelta(minutes=5*(i//hosts))
            cpu=None if i%17==0 else i%101
            r=normalize_poll({"user_name":f"fixture-user-{host}","computer_name":f"fixture-host-{host}",
                "executable_name":"fixture.exe","sample_time":stamp,"cpu_percent":cpu},
                timezone_name="UTC",received_at=received,source_record_id=f"fixture-{i}",fixture=True)
            value=r["normalized"]["cpu_percent"]
            if value is None:unknown+=1
            else:
                numeric=float(value);values.append(numeric);zero+=numeric==0
        sample_durations.append((perf_counter()-before)*1000/n)
    normalization_seconds=perf_counter()-started
    before=perf_counter()
    # Percentiles over known values explicitly; not a claim of complete population coverage.
    metric=sample_percentiles(values,complete_coverage=True)
    aggregate_seconds=perf_counter()-before
    timing=sample_percentiles(sample_durations,complete_coverage=True)["values"]
    if len(values)+unknown!=count:raise AssertionError("synthetic count mismatch")
    return {"data_mode":"fixture","scope":"in-process normalization and known-only CPU samples",
        "events":count,"hosts":hosts,"batch_size":batch_size,"known":len(values),"unknown":unknown,
        "zero":zero,"normalization_seconds":round(normalization_seconds,6),
        "known_aggregate_seconds":round(aggregate_seconds,6),
        "batch_mean_ms_per_row_p50":round(timing["p50"],6),"batch_mean_ms_per_row_p95":round(timing["p95"],6),
        "known_cpu_sample_percentiles":metric["values"],"sql_api_ui_concurrency_slo":"NOT RUN",
        "release_gate":"NOT RUN"}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--count",type=int,default=100_000)
    parser.add_argument("--hosts",type=int,default=1000)
    parser.add_argument("--batch-size",type=int,default=1000)
    args=parser.parse_args()
    print(json.dumps(benchmark(count=args.count,hosts=args.hosts,batch_size=args.batch_size),indent=2))

if __name__=="__main__":main()
