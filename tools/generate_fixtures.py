"""Produce deterministic synthetic C-02 observations; no access to corporate data."""
from __future__ import annotations
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
import argparse
from pathlib import Path

CHANNELS = (("SRC-POLL","POLL"),("SRC-GUARD","GUARD"),("SRC-SESS","SESS-COUNT"),("SRC-SESS","SESS-FLEX"))

def observations(template: dict, count: int):
    if not 1 <= count <= 100_000 or template.get("data_mode") != "fixture":
        raise ValueError("synthetic fixture count/mode invalid")
    base = datetime(2026,12,25,tzinfo=timezone.utc)
    for i in range(count):
        item = deepcopy(template)
        source, channel = CHANNELS[i % len(CHANNELS)]
        moment = (base + timedelta(minutes=5*i)).isoformat().replace("+00:00","Z")
        item.update(source_id=source, channel_id=channel,event_id=f"fixture:{channel}:{i}",event_time_utc=moment,received_at_utc=moment)
        yield item

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--count",type=int,default=12)
    args=parser.parse_args()
    file=Path(__file__).resolve().parents[1]/"tests/fixtures/contracts.json"
    fixture=json.loads(file.read_text(encoding="utf-8"))
    for event in observations(fixture["contracts"]["C-02"],args.count):
        print(json.dumps(event,ensure_ascii=False))
if __name__=="__main__":
    main()
