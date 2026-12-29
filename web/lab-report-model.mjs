// Explicit import boundary for the synthetic C-05 lab. Uses existing report kernel.
import {indexFixtureData,exportFixtureCsv} from "./model.mjs";
import {buildReport,heatMeasure} from "./report-model.mjs";
import {compileDimensionSearch} from "./dimension-filters.mjs";
export const MAX_BYTES=64*1024*1024,MAX_ROWS=100000;
const dayspan=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const marker=(v,p)=>typeof v==="string"&&v.startsWith(p)&&v.length<=200&&!/[\u0000-\u001f\u007f]/.test(v);
const dimensionKeys={product:"product_id",user:"user_id",device:"device_id"};
export function loadLabReport(text){
 if(typeof text!=="string"||text.length>MAX_BYTES)throw Error("Lab file too large");
 const data=JSON.parse(text);
 if(data?.data_mode!=="fixture"||!Array.isArray(data.metrics)||!data.metrics.length||data.metrics.length>MAX_ROWS)throw Error("Nonempty bounded lab fixture required");
 let min="9999-12-31",max="0000-01-01",refCount=0;
 const refs=new Set(),names=Object.fromEntries(Object.keys(dimensionKeys).map(k=>[k,new Set()]));
 for(const r of data.metrics){
  const d=r?.dimensions,s=r?.source,stamp=r?.period?.from;
  if(!d||!s||r.authorization_context!=="fixture-only"||r.definition_version!=="fixture-poll-presence-v2"||
     r.metric_id!=="observed_process_count"||r.unit!=="process"||r.grain!=="5m"||
     r.value!==1||r.coverage!==1||r.quality!=="confirmed"||r.day_status!=="closed"||r.comparison_compatible!==false||
     s.source_id!=="SRC-POLL"||s.channel_id!=="POLL"||s.mapping_version!=="fixture-lab-v1"||
     s.rule_version!=="fixture-poll-presence-v2"||s.resolution_reason!=="synthetic-observation-bucket"||s.revision!==1||
     !marker(d.product_id,"DEMO ")||!marker(d.user_id,"demo_")||!marker(d.device_id,"DEMO-")||
     typeof stamp!=="string"||Date.parse(r.period.to)-Date.parse(stamp)!==300000||Date.parse(stamp)%300000!==0||
     !Array.isArray(s.source_record_refs)||!s.source_record_refs.length)throw Error("Only synthetic lab POLL data is accepted");
  refCount+=s.source_record_refs.length;if(refCount>MAX_ROWS)throw Error("Raw observation cap exceeded");
  for(const ref of s.source_record_refs){
   if(typeof ref!=="string"||!/^fixture-lab--?\d{1,20}$/.test(ref)||refs.has(ref))throw Error("Invalid or repeated lab observation identity");
   refs.add(ref);
  }
  const day=stamp.slice(0,10);if(day<min)min=day;if(day>max)max=day;
  for(const [k,v] of Object.entries(dimensionKeys))names[k].add(d[v]);
 }
 if(dayspan(min,max)<0||dayspan(min,max)>30||!(max<data.business_day))throw Error("Lab period exceeds 31 days");
 return {data:indexFixtureData(data),min,max,names:Object.fromEntries(Object.entries(names).map(([k,v])=>[k,[...v].sort()])),raw:refCount};
}
export function labScope(lab,filters){
 const validDay=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!validDay(filters.from)||!validDay(filters.to)||filters.from<lab.min||filters.to>lab.max||filters.from>filters.to)throw Error("Invalid lab period");
 const scope={channel:"POLL",from:filters.from,to:filters.to};
 for(const key of Object.keys(dimensionKeys)){
  const query=filters[key]??"";
  if(typeof query!=="string"||query.length>200)throw Error("Invalid lab filter");
  if(!query.trim()){scope[key]="";continue}
  const match=compileDimensionSearch(query),selected=lab.names[key].filter(match);
  if(!selected.length)return null;
  // A wildcard matching the complete catalogue need not allocate an OR scope.
  scope[key]=selected.length===lab.names[key].length?"":selected;
  if(selected.length>10000&&scope[key]!=="")throw Error("Narrow the search");
 }
 return scope;
}
export function makeLabReport(lab,filters,view){
 if(!["programs","users","computers"].includes(view))throw Error("Invalid lab view");
 const scope=labScope(lab,filters);
 if(!scope)return {scope:null,report:null};
 return {scope,report:buildReport(lab.data,scope,view)};
}
export function labHeat(cell,view){return heatMeasure(cell,true,view==="programs"?"concurrent":"positive")}
export function labCsv(lab,scope){if(!scope)throw Error("No matched rows");return exportFixtureCsv(lab.data,scope,1)}

// Imported redacted local cache status, never a live source-health claim.
export function readLabSyncStatus(text){
 if(typeof text!=="string"||text.length>16384)throw Error("Status file too large");
 const x=JSON.parse(text),day=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const stamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(v)&&Number.isFinite(Date.parse(v));
 if(x?.scope!=="synthetic-lab"||x.production_ready!==false||![null,"completed","failed"].includes(x.last_attempt))throw Error("Invalid local cache status");
 if(x.checkpoint===null&&x.last_success===null)return {checkpoint:null,last_success:null,last_attempt:x.last_attempt};
 if(!day(x.checkpoint)||!day(x.first_day)||!stamp(x.last_success)||!Number.isInteger(x.covered_days)||
    x.covered_days<1||x.covered_days>31||dayspan(x.first_day,x.checkpoint)!==x.covered_days||
    ![x.retained_process_rows,x.retained_utility_rows].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000)||
    !(x.last_process_event_utc===null||stamp(x.last_process_event_utc))||
    x.source_completeness!=="unverified"||x.utility_time_zone!=="unconfirmed"||x.source_lag_seconds!==null||
    ![null,"temporary_source","read_or_validation_failed"].includes(x.last_error_category))throw Error("Invalid local cache status");
 return Object.fromEntries(["checkpoint","first_day","last_success","last_attempt","covered_days","retained_process_rows",
 "retained_utility_rows","last_process_event_utc","last_error_category"].map(k=>[k,x[k]]));
}

// Redacted synthetic license report, calculated by the existing Python kernels.
// Allowlist only display fields; never derive actual licenses from POLL data.
export function readLabLicenseReport(text){
 if(typeof text!=="string"||text.length>4*1024*1024)throw Error("License report too large");
 const x=JSON.parse(text),day=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(x?.scope!=="synthetic-lab-license-report"||x.data_mode!=="fixture"||x.production_ready!==false||!day(x.as_of)||
    ![null,"SESS-FLEX"].includes(x.seat_source)||!Array.isArray(x.rows)||x.rows.length>500)throw Error("Invalid synthetic license report");
 const seen=new Set(),counts=["catalog_purchased","effective_capacity","days_to_expiry","observed_peak","annual_peak","half_year_peak",
  "saturation_days","baseline_peak_30","baseline_upper_30","scenario_required","gap_annual","gap_scenario","headroom_annual"],
  decimals=["mean_daily_peak_load_pct","forecast_mae","forecast_rmse","trend_ratio_30_183"];
 const rows=x.rows.map(r=>{
  if(!r||!Number.isSafeInteger(r.product_id)||seen.has(r.product_id)||!marker(r.name,"DEMO ")||
    !["known","unknown","ambiguous","not_confirmed"].includes(r.entitlement_status)||
    !["synthetic_scenario","baseline_only","insufficient_evidence","scenario_bound_exceeded"].includes(r.forecast_status)||
    (r.valid_to!==null&&(!day(r.valid_to)||r.valid_to<=x.as_of))||
    ((r.valid_to===null)!==(r.days_to_expiry===null))||
    (r.valid_to!==null&&dayspan(x.as_of,r.valid_to)!==r.days_to_expiry)||
    typeof r.catalog_mismatch!=="boolean"||typeof r.buffer_5pct!=="boolean"||r.support_due!==null||
    !Number.isInteger(r.days_known_365)||r.days_known_365<0||r.days_known_365>365||
    !Number.isInteger(r.days_known_183)||r.days_known_183<0||r.days_known_183>183||r.days_known_183>r.days_known_365||
    counts.some(k=>r[k]!==null&&(!Number.isSafeInteger(r[k])||r[k]<0||r[k]>(k==="baseline_upper_30"?2000000000:1000000000)))||
    decimals.some(k=>r[k]!==null&&(!Number.isFinite(r[k])||r[k]<0))||
    (r.entitlement_status==="known")!==(r.effective_capacity!==null)||
    (r.annual_peak!==null&&r.days_known_365!==365)||(r.half_year_peak!==null&&r.days_known_183!==183)||
    (r.saturation_days!==null&&(r.days_known_365!==365||r.saturation_days>365))||
    (r.scenario_required!==null&&(r.annual_peak===null||r.saturation_days===null||r.baseline_peak_30===null))||
    (r.gap_annual!==null&&(r.effective_capacity===null||r.annual_peak===null||r.gap_annual!==Math.max(0,r.annual_peak-r.effective_capacity)))||
    (r.gap_scenario!==null&&(r.effective_capacity===null||r.scenario_required===null||r.gap_scenario!==Math.max(0,r.scenario_required-r.effective_capacity)))||
    (x.seat_source===null&&(r.days_known_365!==0||r.days_known_183!==0||r.observed_peak!==null||r.annual_peak!==null||r.half_year_peak!==null||
      r.baseline_peak_30!==null||r.scenario_required!==null||r.gap_annual!==null||r.gap_scenario!==null)))throw Error("Invalid product license evidence");
  seen.add(r.product_id);
  return Object.fromEntries(["product_id","name","entitlement_status","forecast_status","valid_to","catalog_mismatch","buffer_5pct","support_due",
   "days_known_365","days_known_183",...counts,...decimals].map(k=>[k,r[k]]));
 });
 return {as_of:x.as_of,seat_source:x.seat_source,rows};
}

// Diagnostics are deliberately separate from C-05 metrics and never imply production admission.
const qualityFields={catalog:["id","name","group","purchased"],process:["id","time","product","user","device","source","event","version"],utility:["time","product","user","device","form","function","project","role","location","version","delta"]};
const qualityChecks={catalog:["invalid_id","duplicate_id","invalid_markers","invalid_purchased"],process:["invalid_id","duplicate_id","invalid_markers","unsupported_event","invalid_product_id","orphan_product","invalid_timestamp","offset_timestamp","outside_window","same_timestamp_observations","repeated_presence_bucket"],utility:["invalid_markers","invalid_timestamp","offset_timestamp","outside_window","identical_utility_occurrences","delta_nonnumeric","utility_name_unmatched","utility_name_ambiguous"]};
const validDay=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const boundedCount=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
export function readLabQualityReport(text){
 if(typeof text!=="string"||text.length>128*1024)throw Error("Quality report too large");
 const x=JSON.parse(text);
 if(x?.scope!=="synthetic-lab-quality"||x.production_ready!==false||x.scan!=="full_table_bounded"||!["sqlite","postgresql"].includes(x.backend)||
    !validDay(x.start)||!validDay(x.end_exclusive)||dayspan(x.start,x.end_exclusive)<1||dayspan(x.start,x.end_exclusive)>31||
    !boundedCount(x.row_cap_per_table,100000)||x.row_cap_per_table<1||!["REVIEW","BLOCKED"].includes(x.status))throw Error("Invalid quality report");
 const sources={};
 for(const d of Object.keys(qualityFields)){
  const s=x.sources?.[d];
  if(!s||!["REVIEW","BLOCKED"].includes(s.status)||s.coverage!==null)throw Error("Invalid source");
  if(s.rows===null){
   if(s.status!=="BLOCKED"||!["row_cap_exceeded","metadata_or_read_failed","source_unavailable"].includes(s.reason))throw Error("Invalid failed scan");
   sources[d]={status:s.status,rows:null,reason:s.reason};continue;
  }
  if(!boundedCount(s.rows,x.row_cap_per_table)||s.declared_complete_source!==false||
     (d==="utility"?s.stable_identity_declared!==null:typeof s.stable_identity_declared!=="boolean"))throw Error("Invalid row count");
  const nulls={},checks={};
  for(const k of qualityFields[d]){if(!boundedCount(s.nulls?.[k],s.rows))throw Error("Invalid null count");nulls[k]=s.nulls[k]}
  for(const k of qualityChecks[d]){
   const n=s.checks?.[k];if(n===null&&["orphan_product","utility_name_unmatched","utility_name_ambiguous"].includes(k)){checks[k]=null;continue}
   if(!boundedCount(n,s.rows))throw Error("Invalid check count");checks[k]=n;
  }
  if(d==="utility"&&(s.duration!==null||s.identity!=="unconfirmed"||s.exact_repeat_is_duplicate!==false))throw Error("Invalid utility semantics");
  const row={status:s.status,rows:s.rows,nulls,checks,stable_identity_declared:s.stable_identity_declared};
  if(d==="catalog"){if(s.window_rows!==null||!boundedCount(s.duplicate_name_occurrences,s.rows))throw Error("Invalid catalogue");row.duplicate_name_occurrences=s.duplicate_name_occurrences}
  else{
   const days=s.observed_day_counts,span=dayspan(x.start,x.end_exclusive);
   if(!boundedCount(s.window_rows,s.rows)||!Array.isArray(days)||days.length!==span||days.some((v,i)=>!validDay(v?.day)||dayspan(x.start,v.day)!==i||!boundedCount(v.rows,s.rows))||
      days.reduce((n,v)=>n+v.rows,0)!==s.window_rows||days.filter(v=>v.rows===0).length!==s.days_without_observations||
      s.window_rows+checks.outside_window+checks.invalid_timestamp+checks.offset_timestamp!==s.rows)throw Error("Invalid observed days");
   Object.assign(row,{window_rows:s.window_rows,observed_day_counts:days.map(v=>({day:v.day,rows:v.rows})),days_without_observations:s.days_without_observations});
  }
  const critical=["invalid_id","duplicate_id","invalid_markers","invalid_purchased","unsupported_event","invalid_product_id","orphan_product","invalid_timestamp","offset_timestamp"];
  if(s.status==="REVIEW"&&(critical.some(k=>checks[k]>0)||d!=="utility"&&!s.stable_identity_declared||d==="process"&&checks.orphan_product===null))throw Error("Invalid quality status");
  sources[d]=row;
 }
 if((x.status==="BLOCKED")!==Object.values(sources).some(s=>s.status==="BLOCKED"))throw Error("Invalid overall status");
 const plan=x.batch_plan;
 if(!plan||!["NOT RUN","BLOCKED","REVIEW"].includes(plan.status)||!boundedCount(plan.row_cap_per_source,100000)||plan.row_cap_per_source<1||
    plan.source_completeness!=="unverified"||!Array.isArray(plan.batches)||plan.batches.length>31||!Array.isArray(plan.oversized_days)||plan.oversized_days.length>31)throw Error("Invalid batch plan");
 const cap=plan.row_cap_per_source,batches=[];
 if(plan.status==="REVIEW"){
  if(x.status!=="REVIEW"||sources.catalog.rows>cap||!plan.batches.length||plan.oversized_days.length)throw Error("Invalid plan readiness");
  let previous=x.start;
  for(const b of plan.batches){
   if(b.start!==previous||!validDay(b.end_exclusive)||dayspan(b.start,b.end_exclusive)<1||b.end_exclusive>x.end_exclusive)throw Error("Invalid batch range");
   const sum=d=>sources[d].observed_day_counts.filter(v=>v.day>=b.start&&v.day<b.end_exclusive).reduce((n,v)=>n+v.rows,0);
   if(!boundedCount(b.process_rows,cap)||!boundedCount(b.utility_rows,cap)||b.process_rows!==sum("process")||b.utility_rows!==sum("utility"))throw Error("Invalid batch counts");
   previous=b.end_exclusive;batches.push({start:b.start,end_exclusive:b.end_exclusive,process_rows:b.process_rows,utility_rows:b.utility_rows});
  }
  if(previous!==x.end_exclusive)throw Error("Incomplete plan");
 }else{
  if(plan.batches.length||plan.status==="NOT RUN"&&x.status!=="BLOCKED"||plan.status==="BLOCKED"&&x.status!=="REVIEW")throw Error("Invalid plan state");
  if(plan.status==="BLOCKED"){
   const oversized=sources.process.observed_day_counts.filter((v,i)=>Math.max(v.rows,sources.utility.observed_day_counts[i].rows)>cap).map(v=>v.day);
   if(JSON.stringify(oversized)!==JSON.stringify(plan.oversized_days)||(!oversized.length&&(sources.catalog.rows<=cap||plan.reason!=="catalogue_exceeds_batch_cap")))throw Error("Invalid blocked plan");
  }else if(plan.oversized_days.length)throw Error("Invalid plan state");
 }
 return {status:x.status,backend:x.backend,start:x.start,end_exclusive:x.end_exclusive,sources,
  batch_plan:{status:plan.status,row_cap_per_source:cap,batches,oversized_days:plan.oversized_days.slice()}};
}

const compatFields=["record_id","event_time","modified_time","product","utility","user","device"];
const compatReasons=["nullability_mismatch","sqlite_dynamic_affinity","sqlite_affinity_or_encoding_review","integer_range_or_type","integer_range_review","text_type","text_capacity","text_encoding_collation_review","decimal_type","decimal_capacity","decimal_rounding_review","timestamp_timezone_type","timestamp_precision","timestamp_semantics_review","value_domain_review","type_family","unsupported_type_semantics","exact_column_missing"];
export function readLabCompatReport(text){
 if(typeof text!=="string"||text.length>128*1024)throw Error("Compatibility report too large");
 const x=JSON.parse(text);
 if(x?.scope!=="synthetic-lab-compatibility"||x.production_ready!==false||!["sqlite","postgresql"].includes(x.backend)||!["BLOCKED","REVIEW","NOT RUN"].includes(x.status))throw Error("Invalid compatibility report");
 const sources={};
 for(const d of ["programs","utilities"]){
  const s=x.sources?.[d];
  if(!s||!["BLOCKED","REVIEW","NOT RUN"].includes(s.status))throw Error("Invalid source");
  if(s.reason!==undefined){
   if(!((s.status==="BLOCKED"&&s.reason==="local_metadata_unavailable")||(s.status==="NOT RUN"&&s.reason==="source_metadata_missing")))throw Error("Invalid reason");
   sources[d]={status:s.status,reason:s.reason};continue;
  }
  if(typeof s.local_stable_key_declared!=="boolean"||typeof s.source_mapping_complete!=="boolean"||
    !boundedCount(s.local_declared_foreign_keys,256)||!boundedCount(s.local_mapped_fk_columns,256)||
    s.source_foreign_keys!=="NOT RUN"||s.data_compatibility!=="NOT RUN"||!s.fields||Array.isArray(s.fields)||typeof s.fields!=="object")throw Error("Invalid metadata");
  const fields={};
  for(const [k,v] of Object.entries(s.fields)){
   if(!compatFields.includes(k)||!["REVIEW","BLOCKED"].includes(v?.status)||!compatReasons.includes(v.reason))throw Error("Invalid field");
   fields[k]={status:v.status,reason:v.reason};
  }
  const mandatory=["record_id","event_time",d==="programs"?"product":"utility","user","device"];
  if(s.source_mapping_complete&&mandatory.some(k=>!Object.hasOwn(fields,k)))throw Error("Missing mandatory field");
  const blocked=!s.local_stable_key_declared||!s.source_mapping_complete||Object.values(fields).some(v=>v.status==="BLOCKED");
  if(s.status!==(blocked?"BLOCKED":"REVIEW"))throw Error("Invalid compatibility state");
  sources[d]={status:s.status,local_stable_key_declared:s.local_stable_key_declared,source_mapping_complete:s.source_mapping_complete,local_declared_foreign_keys:s.local_declared_foreign_keys,local_mapped_fk_columns:s.local_mapped_fk_columns,fields};
 }
 const status=Object.values(sources).some(v=>v.status==="BLOCKED")?"BLOCKED":Object.values(sources).some(v=>v.status==="NOT RUN")?"NOT RUN":"REVIEW";
 if(x.status!==status)throw Error("Invalid overall state");
 return {status,backend:x.backend,sources};
}

// Local batch queue checkpoint; never a live server monitor or coverage claim.
export function readLabBatchStatus(text){
 if(typeof text!=="string"||text.length>128*1024)throw Error("Batch status too large");
 const x=JSON.parse(text),states=["READY","PAUSED","BLOCKED","COMPLETE"];
 if(x?.scope!=="synthetic-lab-batch"||x.production_ready!==false||x.source_completeness!=="unverified"||!states.includes(x.status)||
    !validDay(x.start)||!validDay(x.end_exclusive)||dayspan(x.start,x.end_exclusive)<1||dayspan(x.start,x.end_exclusive)>31||
    !boundedCount(x.batches_total,31)||x.batches_total<1||!boundedCount(x.batches_completed,x.batches_total)||
    !boundedCount(x.read_limit,100000)||x.read_limit<1||!boundedCount(x.retained_limit,100000)||x.retained_limit<1||
    !Array.isArray(x.tasks)||x.tasks.length!==x.batches_total||!boundedCount(x.elapsed_committed_ms,31*86400000))throw Error("Invalid batch status");
 let previous=x.start,p=0,u=0,expectedP=0,expectedU=0;
 const tasks=x.tasks.map((t,i)=>{
  if(t?.start!==previous||!validDay(t.end_exclusive)||dayspan(t.start,t.end_exclusive)<1||t.end_exclusive>x.end_exclusive||
     !boundedCount(t.process_rows,x.read_limit)||!boundedCount(t.utility_rows,x.read_limit)||!boundedCount(t.attempts,3)||
     (i<x.batches_completed?t.status!=="done"||t.attempts===0:
       i===x.batches_completed?!["pending","failed"].includes(t.status)||(t.status==="pending")!==(t.attempts===0):t.status!=="pending"||t.attempts!==0))throw Error("Invalid task");
  previous=t.end_exclusive;expectedP+=t.process_rows;expectedU+=t.utility_rows;
  if(i<x.batches_completed){p+=t.process_rows;u+=t.utility_rows}
  return Object.fromEntries(["start","end_exclusive","process_rows","utility_rows","attempts","status"].map(k=>[k,t[k]]));
 });
 const state=x.batches_completed===tasks.length?"COMPLETE":tasks[x.batches_completed].status==="failed"?"BLOCKED":x.batches_completed?"PAUSED":"READY";
 const checkpoint=x.batches_completed?tasks[x.batches_completed-1].end_exclusive:null;
 const errorCodes=["temporary_source","source_read_failed","plan_count_changed","catalog_changed","validation_failed","cache_byte_cap"];
 const rate=x.elapsed_committed_ms?Math.round((p+u)*100000/x.elapsed_committed_ms)/100:null;
 if(previous!==x.end_exclusive||x.checkpoint!==checkpoint||x.status!==state||x.process_rows!==p||x.utility_rows!==u||
    x.expected_process_rows!==expectedP||x.expected_utility_rows!==expectedU||Math.max(expectedP,expectedU)>x.retained_limit||
    (rate===null?x.committed_rows_per_second!==null:!Number.isFinite(x.committed_rows_per_second)||Math.abs(x.committed_rows_per_second-rate)>0.011)||
    (state==="BLOCKED"?x.last_attempt!=="failed"||!errorCodes.includes(x.last_error_category):
      x.last_error_category!==null||x.last_attempt!==(state==="READY"?null:"done")))throw Error("Invalid checkpoint");
 return {status:state,start:x.start,end_exclusive:x.end_exclusive,checkpoint,batches_total:tasks.length,batches_completed:x.batches_completed,
  process_rows:p,utility_rows:u,expected_process_rows:expectedP,expected_utility_rows:expectedU,
  elapsed_committed_ms:x.elapsed_committed_ms,committed_rows_per_second:x.committed_rows_per_second,last_error_category:x.last_error_category,tasks};
}
