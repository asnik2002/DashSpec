"""M18 deterministic fixture baseline forecasting, temporal holdout without leakage."""
from datetime import date,timedelta
from math import sqrt
from .core import ContractError,validate_number

def forecast_baseline(rows,*,as_of,horizon,holdout,season,method,minimum_train,series_key):
    """Daily closed observations only. Gaps/unknown refuse a forecast; no imputation.
    Rolling-origin one-step backtest; multi-step forecast recursively uses own outputs.
    """
    if type(as_of) is not date or method not in ("naive","seasonal") or any(type(x) is not int or x<1 for x in (horizon,holdout,season,minimum_train)) or horizon>1096:
        raise ContractError("invalid forecast configuration")
    if not isinstance(series_key,str) or not series_key:raise ContractError("explicit series identity required")
    visible={};revisions={}
    for r in rows:
        if r.get("data_mode")!="fixture" or type(r.get("day")) is not date:raise ContractError("fixture daily observation required")
        if r.get("series_key")!=series_key:raise ContractError("mixed forecast series")
        day=r["day"]
        if day>=as_of:continue
        if r.get("recorded_day") is None or type(r["recorded_day"]) is not date:raise ContractError("as-of evidence required")
        if r["recorded_day"]>as_of:continue
        rev=r.get("revision")
        if type(rev) is not int or rev<1:raise ContractError("revision required")
        revisions.setdefault(day,[]).append(r)
        old=visible.get(day)
        if old and old["revision"]==rev and old!=r:raise ContractError("conflicting revision")
        if old is None or rev>old["revision"]:visible[day]=r
    ordered=sorted(visible.values(),key=lambda r:r["day"])
    insufficient={"status":"insufficient_history","predictions":[],"mae":None,"rmse":None,"uncertainty":None}
    needed=max(minimum_train,season if method=="seasonal" else 1)
    if len(ordered)<needed+holdout:return insufficient
    for i,r in enumerate(ordered):
        validate_number(r["value"])
        if r.get("day_status") not in ("closed","corrected") or r["value"] is None or r["value"]<0 or (i and r["day"]!=ordered[i-1]["day"]+timedelta(days=1)):
            return insufficient
    # Forecast starts after last historical day; refuse stale history.
    if ordered[-1]["day"]!=as_of-timedelta(days=1):return insufficient
    values=[r["value"] for r in ordered];offset=1 if method=="naive" else season
    split=len(values)-holdout
    errors=[]
    for i in range(split,len(values)):
        target=ordered[i]["day"]
        past=ordered[i-offset]["day"]
        available=[r for r in revisions[past] if r["recorded_day"]<=target]
        if not available:return insufficient
        prior=max(available,key=lambda r:r["revision"])
        if prior.get("day_status") not in ("closed","corrected") or prior["value"] is None:return insufficient
        validate_number(prior["value"])
        if prior["value"]<0:raise ContractError("negative demand")
        errors.append(values[i]-prior["value"])
    mae=sum(abs(x) for x in errors)/len(errors);rmse=sqrt(sum(x*x for x in errors)/len(errors))
    band=max(abs(x) for x in errors)
    predictions=[]
    work=list(values)
    for i in range(horizon):
        prediction=work[-offset];work.append(prediction)
        predictions.append({"day":as_of+timedelta(days=i),"value":prediction,"lower":max(0,prediction-band),"upper":prediction+band})
    return {"status":"fixture_baseline","series_key":series_key,"method":method,"train_end":ordered[split-1]["day"],"test_start":ordered[split]["day"],
            "predictions":predictions,"mae":mae,"rmse":rmse,
            "uncertainty":{"method":"max_absolute_holdout_error","calibrated_probability":None},
            "evidence":tuple((r["day"],r["revision"]) for r in ordered)}
