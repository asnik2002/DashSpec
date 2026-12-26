"""M22 local model-independent fixture broker. Model output is untrusted JSON, never SQL."""
from .access import authorized_rows, FixturePrincipal
from .core import ContractError,validate_number,validate_source

METRICS={
 ("observed_process_count","POLL"):("SRC-POLL","POLL","process"),
 ("active_session_observed","GUARD"):("SRC-GUARD","GUARD","session"),
 ("active_session_observed","SESS-COUNT"):("SRC-SESS","SESS-COUNT","session"),
 ("license_used","SESS-FLEX"):("SRC-SESS","SESS-FLEX","license"),
}
FIELDS=("metric","source","channel","unit","value","day_status","evidence_ref","definition_version")
def answer_metric(principal,rows,request,*,max_rows):
    """Only exact structured read intent. No free-text SQL, shell or model capability."""
    if not isinstance(request,dict) or set(request)!={"intent","metric","channel","organization","product","from_day","to_day"} or request["intent"]!="metric_observations":
        raise ContractError("unsupported intent or request keys")
    from datetime import date
    if not isinstance(request["metric"],str) or not isinstance(request["channel"],str) or (request["metric"],request["channel"]) not in METRICS or not all(isinstance(request[k],str) and request[k] for k in ("organization","product","from_day","to_day")):
        raise ContractError("invalid controlled query")
    try:a,b=date.fromisoformat(request["from_day"]),date.fromisoformat(request["to_day"])
    except ValueError as e:raise ContractError("invalid date filter") from e
    if a>b or type(max_rows) is not int or not 1<=max_rows<=10000:raise ContractError("invalid request bounds")
    if not isinstance(principal,FixturePrincipal) or principal.data_mode!="fixture" or not any(g.action=="read" and g.organization==request["organization"] for g in principal.grants):
        raise ContractError("scope denied")
    source,channel,unit=METRICS[(request["metric"],request["channel"])]
    filters={"metric":request["metric"],"organization_id":request["organization"],"product":request["product"],"source":source,"channel":channel,"unit":unit}
    # ACL before date filtering or response truncation; date also a granted field.
    selected=authorized_rows(principal,rows,action="read",fields=(*FIELDS,"day"),filters=filters)
    output=[]
    for r in selected:
        validate_source(r["source"],r["channel"],fixture=True,profile="test")
        validate_number(r["value"])
        try:day=date.fromisoformat(r["day"])
        except (TypeError,ValueError) as e:raise ContractError("invalid fixture date") from e
        if not a<=day<=b:continue
        if r["day_status"] not in ("provisional","awaiting_close","closed","corrected","incomplete") or not r["evidence_ref"]:
            raise ContractError("missing quality/provenance")
        output.append(r)
    output.sort(key=lambda r:(r["day"],r["evidence_ref"]))
    return {"mode":"fixture_rule_broker","observations":output[:max_rows],"truncated":len(output)>max_rows,
            "model_status":"NOT RUN","external_actions":False,
            "note":"Observed values only, no cross-source aggregation; missing values remain unknown."}

def report_draft(request,*,allowed_templates):
    """Untrusted model proposal can only select a template; no save/send/execute."""
    if not isinstance(request,dict) or set(request)!={"intent","template"} or request["intent"]!="report_draft" or not isinstance(request["template"],str) or request["template"] not in allowed_templates:
        raise ContractError("unsupported draft")
    return {"template":request["template"],"status":"draft","requires_human_confirmation":True,"external_actions":False}
