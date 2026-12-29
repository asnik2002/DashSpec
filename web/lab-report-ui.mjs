import {MAX_BYTES,loadLabReport,makeLabReport,labHeat,labCsv,readLabSyncStatus,readLabLicenseReport,readLabQualityReport,readLabCompatReport,readLabBatchStatus} from "./lab-report-model.mjs";
const $=id=>document.getElementById(id),elm=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);return e};
let lab=null,current=null,epoch=0,groupPage=0,sessionPage=0;
const size=100;
function table(id,head,rows){
 const target=$(id),thead=elm("thead"),tr=elm("tr");head.forEach(v=>tr.append(elm("th",v)));thead.append(tr);
 const body=elm("tbody");for(const row of rows){const tr=elm("tr");for(const v of row){const td=elm("td");if(v instanceof Node)td.append(v);else td.textContent=v??"—";tr.append(td)}body.append(tr)}target.replaceChildren(thead,body);
}
function pager(id,count,page,callback){
 const pages=Math.max(1,Math.ceil(count/size)),prev=elm("button","←"),next=elm("button","→");
 prev.type=next.type="button";prev.disabled=page===0;next.disabled=page+1>=pages;
 prev.onclick=()=>callback(page-1);next.onclick=()=>callback(page+1);$(id).replaceChildren(prev,elm("span",(page+1)+" / "+pages+" · "+count),next);
}
function reset(){
 epoch++;lab=null;current=null;$("report").hidden=true;$("export").disabled=true;$("file").value="";
 for(const id of ["groups","heat","sessions","kpis","groupPages","sessionPages"])$(id).replaceChildren();
}
$("clear").onclick=()=>{reset();$("status").textContent="Данные очищены / Cleared"};
$("file").onchange=async e=>{
 const f=e.target.files[0];reset();const token=epoch;
 if(!f)return;
 try{
  if(f.size>MAX_BYTES)throw Error("file size");
  const parsed=loadLabReport(await f.text());if(token!==epoch)return;
  lab=parsed;
  for(const k of ["product","user","device"])$(k).value="";
  for(const k of ["from","to"]){$(k).min=lab.min;$(k).max=lab.max;$(k).value=k==="from"?lab.min:lab.max}
  $("report").hidden=false;render();
 }catch{if(token===epoch){reset();$("status").textContent="Файл не принят: требуется ограниченный синтетический C-05 / Invalid lab fixture"}}
};
function groupRender(r){
 const rows=r?.groups??[];table("groups",["Группа / Group","Наблюдения / Slots","Пользователи / Users","ПК / Computers","Сеансы / Sessions","Часы ПК / Est. PC h"],
 rows.slice(groupPage*size,(groupPage+1)*size).map(x=>[x.name,x.positive,x.users,x.computers,x.usage?.sessionCount,x.usage?.deviceMinutes==null?null:(x.usage.deviceMinutes/60).toFixed(2)]));
 pager("groupPages",rows.length,groupPage,p=>{groupPage=p;groupRender(r)});
}
function sessionRender(r,scope){
 const rows=r?.usage?.sessions??[],start=Date.parse(scope?.from),end=Date.parse(scope?.to)+86400000,span=end-start;
 table("sessions",["ПО / Product","User","Device","Начало UTC / Start","Конец UTC / End","Мин / Min","Gantt"],rows.slice(sessionPage*size,(sessionPage+1)*size).map(x=>{
  const bar=elm("div"),fill=elm("i");bar.className="bar";fill.style.left=Math.max(0,(Date.parse(x.start)-start)/span*100)+"%";
  fill.style.width=Math.max(0,(Date.parse(x.end)-Date.parse(x.start))/span*100)+"%";bar.append(fill);
  return [...JSON.parse(x.identity),x.start,x.end,x.minutes,bar];
 }));
 pager("sessionPages",rows.length,sessionPage,p=>{sessionPage=p;sessionRender(r,scope)});
}
function render(){
 if(!lab)return;
 try{
  current=makeLabReport(lab,Object.fromEntries(["from","to","product","user","device"].map(k=>[k,$(k).value])),$("view").value);
  const r=current.report,view=$("view").value;
  groupPage=sessionPage=0;$("export").disabled=!current.scope||!r?.rows;
  $("status").textContent="Синтетический набор / Lab fixture: "+lab.raw+" raw · "+lab.data.metrics.length+" slots";
  const kpis=[["Наблюдения / Slots",r?.rows??0],["ПО / Products",r?.unique.products??0],["Пользователи / Users",r?.unique.users??0],["Компьютеры / PCs",r?.unique.computers??0],["Сеансы / Sessions",r?.usage?.sessionCount??"—"]];
  $("kpis").replaceChildren(...kpis.map(([label,value])=>{const el=elm("div");el.append(elm("span",label),elm("strong",value));return el}));
  groupRender(r);sessionRender(r,current.scope);
  $("heatLabel").textContent=view==="programs"?"Пиковое одновременное присутствие / Peak concurrent presence; — нет наблюдений":"Количество наблюдений / Observation count; — нет наблюдений";
  const matrix=r?.matrix??[],values=matrix.map(x=>x.cells.map(c=>labHeat(c,view))),max=Math.max(1,...values.flat().filter(x=>x!==null));
  table("heat",["Группа / Group",...(r?.days??[])],matrix.map((x,i)=>[x.name,...values[i].map(v=>{const el=elm("span",v??"—");el.style.display="block";el.style.padding="2px";if(v!==null)el.style.backgroundColor="rgba(45,165,160,"+(0.15+0.8*v/max)+")";return el})]));
 }catch{current=null;$("export").disabled=true;$("status").textContent="Ошибка фильтра / Invalid range or filter";for(const id of ["groups","heat","sessions","kpis","groupPages","sessionPages"])$(id).replaceChildren()}
}
$("filters").onsubmit=e=>{e.preventDefault();render()};
$("export").onclick=()=>{
 if(!lab||!current?.scope||!current.report?.rows)return;
 const url=URL.createObjectURL(new Blob([labCsv(lab,current.scope)],{type:"text/csv;charset=utf-8"})),a=elm("a");a.href=url;a.download="dashspec-lab-fixture.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};


// Local status import is independent of the selected report data.
let statusEpoch=0;
$("syncClear").onclick=()=>{statusEpoch++;$("syncFile").value="";$("syncTable").replaceChildren();$("syncStatus").textContent="Статус очищен / Cleared"};
$("syncFile").onchange=async e=>{
 const file=e.target.files[0],token=++statusEpoch;
 $("syncTable").replaceChildren();
 try{
  if(!file||file.size>16384)throw Error("invalid");
  const x=readLabSyncStatus(await file.text());if(token!==statusEpoch)return;
  const labels={checkpoint:"Контрольная точка (не включая) / End exclusive",first_day:"Первый день / First day",
   last_success:"Последнее успешное чтение / Last success UTC",last_attempt:"Последняя попытка / Last attempt",
   covered_days:"Дней прочитано / Days read",retained_process_rows:"События ПО / Process rows",retained_utility_rows:"Записи утилит / Utility rows",
   last_process_event_utc:"Последнее наблюдение ПО / Last process UTC",last_error_category:"Категория ошибки / Error category"};
  table("syncTable",["Показатель / Item","Значение / Value"],Object.entries(x).map(([k,v])=>[labels[k],v]));
  $("syncStatus").textContent=x.last_attempt==="failed"?"Сбой — сохранена прежняя контрольная точка / Failed; previous checkpoint retained":"Локальный снимок; полнота источника не доказана / Local snapshot; completeness unverified";
 }catch{if(token===statusEpoch)$("syncStatus").textContent="Некорректный файл статуса / Invalid status file"}
};


// License report is an independent local evidence file; no cross-channel join.
let licenseEpoch=0,licenseData=null,licensePage=0;
function renderLicense(){
 const rows=licenseData?.rows??[];
 table("licenseTable",["ПО / Product","Каталог / Bought","Права / Capacity","До / Expires","Дней / Days","365 known","183 known",
 "Max 365","Max 183","Пик нагрузки % / Mean daily peak","Дней ≥100%","Baseline 30","MAE","RMSE","Trend","Сценарий / Scenario","Докупить (max)","Докупить (scenario)","ТП / Support","Статус / Status"],
 rows.slice(licensePage*size,(licensePage+1)*size).map(r=>[r.name,r.catalog_purchased,r.effective_capacity,r.valid_to,r.days_to_expiry,r.days_known_365,r.days_known_183,
  r.annual_peak,r.half_year_peak,r.mean_daily_peak_load_pct,r.saturation_days,r.baseline_peak_30,r.forecast_mae,r.forecast_rmse,r.trend_ratio_30_183,
  r.scenario_required===null?null:r.scenario_required+(r.buffer_5pct?" (+5%)":""),r.gap_annual,r.gap_scenario,r.support_due,
  r.entitlement_status+" · "+r.forecast_status+(r.catalog_mismatch?" · catalog mismatch":"")]));
 pager("licensePages",rows.length,licensePage,p=>{licensePage=p;renderLicense()});
}
$("licenseClear").onclick=()=>{licenseEpoch++;licenseData=null;$("licenseFile").value="";$("licenseTable").replaceChildren();$("licensePages").replaceChildren();$("licenseStatus").textContent="Отчёт очищен / Cleared"};
$("licenseFile").onchange=async e=>{
 const f=e.target.files[0],token=++licenseEpoch;
 licenseData=null;$("licenseTable").replaceChildren();$("licensePages").replaceChildren();
 try{
  if(!f||f.size>4*1024*1024)throw Error("invalid");
  const data=readLabLicenseReport(await f.text());if(token!==licenseEpoch)return;
  licenseData=data;licensePage=0;renderLicense();
  $("licenseStatus").textContent="Синтетический отчёт / Synthetic report · "+data.as_of+" · "+(data.seat_source??"seat evidence missing");
 }catch{if(token===licenseEpoch)$("licenseStatus").textContent="Некорректный файл лицензий / Invalid license report"}
};

function diagnosticImport(prefix,read,draw,ids){
 let serial=0;
 const clear=()=>{for(const id of ids)$(id).replaceChildren();if(prefix==="batch")$("batchProgress").hidden=true};
 $(prefix+"Clear").onclick=()=>{serial++;clear();$(prefix+"File").value="";$(prefix+"Status").textContent="Очищено / Cleared"};
 $(prefix+"File").onchange=async e=>{
  const token=++serial,f=e.target.files?.[0];clear();
  try{
   if(!f||f.size>128*1024)throw Error("invalid");
   const r=read(await f.text());if(token!==serial)return;
   draw(r);$(prefix+"Status").textContent=(r.backend?r.backend+" · ":"")+r.status+" · synthetic / production NOT RUN";
  }catch{if(token===serial){clear();$(prefix+"Status").textContent="Некорректный отчёт / Invalid report"}}
 };
}
diagnosticImport("quality",readLabQualityReport,r=>{
 const rows=Object.entries(r.sources);
 table("qualityTable",["Источник / Source","Статус / Status","Строк / Rows","В окне / In window","Дней без наблюдений / Days without observations","Ключ / Key"],rows.map(([d,s])=>[d,s.status+(s.reason?" · "+s.reason:""),s.rows,s.window_rows,s.days_without_observations,s.stable_identity_declared===null||s.stable_identity_declared===undefined?"—":s.stable_identity_declared?"Да / Yes":"Нет / No"]));
 table("qualityChecks",["Источник / Source","Проверка / Check","Количество / Count"],rows.flatMap(([d,s])=>[...Object.entries(s.checks??{}).map(([k,v])=>[d,k,v]),...Object.entries(s.nulls??{}).map(([k,v])=>[d,"NULL · "+k,v])]));
 table("qualityDays",["Источник / Source","Дата / Day","Наблюдения / Observations"],rows.flatMap(([d,s])=>(s.observed_day_counts??[]).map(x=>[d,x.day,x.rows])));
 const plan=r.batch_plan;
 table("qualityPlan",["Статус / Status","Начало / Start","До / End exclusive","Процессы / Process","Утилиты / Utility","Лимит / Cap"],plan.batches.length?plan.batches.map(b=>[plan.status,b.start,b.end_exclusive,b.process_rows,b.utility_rows,plan.row_cap_per_source]):[[plan.status,plan.oversized_days.join(", "),null,null,null,plan.row_cap_per_source]]);
},["qualityTable","qualityChecks","qualityDays","qualityPlan"]);
diagnosticImport("compat",readLabCompatReport,r=>{
 table("compatTable",["Источник / Source","Поле / Field","Статус / Status","Причина / Reason"],Object.entries(r.sources).flatMap(([d,s])=>[[d,"Ключ / Key",s.status,s.reason??("stable key: "+s.local_stable_key_declared+" · declared FK: "+s.local_declared_foreign_keys)],...Object.entries(s.fields??{}).map(([k,v])=>[d,k,v.status,v.reason])]));
},["compatTable"]);

diagnosticImport("batch",readLabBatchStatus,r=>{
 const progress=$("batchProgress");progress.max=r.batches_total;progress.value=r.batches_completed;progress.hidden=false;
 table("batchSummary",["Пакеты / Batches","Контрольная точка / Checkpoint","Процессы / Processes","Утилиты / Utilities","Строк/с / Rows/s","Ошибка / Error"],
  [[r.batches_completed+" / "+r.batches_total,r.checkpoint,r.process_rows+" / "+r.expected_process_rows,r.utility_rows+" / "+r.expected_utility_rows,r.committed_rows_per_second,r.last_error_category]]);
 table("batchTable",["Начало / Start","До / End exclusive","План процессов / Process","План утилиты / Utility","Попытки / Attempts","Статус / Status"],
  r.tasks.map(t=>[t.start,t.end_exclusive,t.process_rows,t.utility_rows,t.attempts,t.status]));
},["batchSummary","batchTable"]);
