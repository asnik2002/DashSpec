"""Candidate analytics read service. Fixture authorization only; no HTTP listener."""
from datetime import date
from .access import require_scoped_grants, authorized_rows
from .core import ContractError

FIELDS=("slot_day","product_id","observations","unique_users","peak_users","generation")

def daily_page(principal, rows, *, organization, department, start, end, offset=0, limit=100):
    if type(start) is not date or type(end) is not date or not 1 <= (end-start).days <= 366:
        raise ContractError("bounded half-open date range required")
    if type(offset) is not int or not 0<=offset<=100000 or type(limit) is not int or not 1<=limit<=1000:
        raise ContractError("invalid page")
    require_scoped_grants(principal,action="read",fields=FIELDS,filters={},organization=organization,department=department)
    def scoped():
        for row in rows:
            if row.get("organization_id")==organization and (department is None or row.get("department_id")==department):
                yield row
    selected=authorized_rows(principal,scoped(),action="read",fields=FIELDS)
    items=[]
    for row in selected:
        try:
            day=date.fromisoformat(row["slot_day"])
        except (TypeError,ValueError) as exc:
            raise ContractError("invalid day") from exc
        if start<=day<end:
            items.append(row)
    items.sort(key=lambda r:(r["slot_day"],r["product_id"],r["generation"]))
    return {"data_mode":"fixture","total":len(items),"offset":offset,"limit":limit,"items":items[offset:offset+limit]}

def health():
    return {"data_mode":"fixture","sql_server":"not_connected","sources":"not_connected","production_enabled":False}
