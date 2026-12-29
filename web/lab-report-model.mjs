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
