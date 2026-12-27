"""Deterministic streaming synthetic POLL generator; no database access."""
import argparse
import csv
import sys
from datetime import datetime,timedelta,timezone

def rows(users=400,products=120,active=5,days=250,limit=None):
    if not 1<=users<=100000 or not 1<=active<=products<=10000 or not 1<=days<=3660 or (limit is not None and limit<0):
        raise ValueError("invalid dimensions")
    start=datetime(2026,1,1,8,5,tzinfo=timezone.utc)
    n=0
    for d in range(days):
        for slot in range(120):
            stamp=start+timedelta(days=d,minutes=5*slot)
            for u in range(users):
                for p in range(active):
                    if limit is not None and n>=limit: return
                    n+=1
                    yield (stamp.isoformat(),u+1,(u*active+p+d+slot)%products+1,u+1,n)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name,default in (("users",400),("products",120),("active",5),("days",250),("limit",None)):
        p.add_argument("--"+name,type=int,default=default)
    a=p.parse_args()
    w=csv.writer(sys.stdout)
    w.writerow(("slot_end_utc","user_id","product_id","device_id","synthetic_id"))
    w.writerows(rows(**vars(a)))
if __name__=="__main__": main()
