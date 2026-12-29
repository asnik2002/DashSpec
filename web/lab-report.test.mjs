import test from "node:test";
import assert from "node:assert/strict";
import {loadLabReport,makeLabReport,labCsv,labHeat} from "./lab-report-model.mjs";
const item=(id,p="DEMO CAD",u="demo_a",d="DEMO-PC1",from="2026-11-01T08:00:00.000Z")=>({
 metric_id:"observed_process_count",definition_version:"fixture-poll-presence-v2",
 dimensions:{product_id:p,user_id:u,device_id:d},period:{from,to:new Date(Date.parse(from)+300000).toISOString()},
 grain:"5m",value:1,unit:"process",quality:"confirmed",coverage:1,
 source:{source_id:"SRC-POLL",channel_id:"POLL",source_record_refs:["fixture-lab-"+id],mapping_version:"fixture-lab-v1",rule_version:"fixture-poll-presence-v2",resolution_reason:"synthetic-observation-bucket",revision:1},
 authorization_context:"fixture-only",computed_at:"2026-11-02T00:00:00.000Z",day_status:"closed",comparison_compatible:false});
const fixture=metrics=>JSON.stringify({data_mode:"fixture",business_day:"2026-11-02",metrics});
const scope={from:"2026-11-01",to:"2026-11-01",product:"",user:"",device:""};
test("reports, Gantt, heatmaps and CSV reuse original kernel",()=>{
 const lab=loadLabReport(fixture([item(1),item(2,"DEMO CAD","demo_a","DEMO-PC1","2026-11-01T08:05:00.000Z"),item(3,"DEMO BIM","demo_b","DEMO-PC2")]));
 const result=makeLabReport(lab,scope,"programs");
 assert.equal(result.report.rows,3);
 assert.equal(result.report.usage.sessionCount,2);
 assert.equal(result.report.usage.deviceMinutes,15);
 assert.equal(result.report.matrix.length,2);
 assert.equal(labHeat(result.report.matrix[0].cells[0],"programs"),1);
 assert.match(labCsv(lab,result.scope),/fixture-lab-1/);
 for(const view of ["users","computers"])assert.equal(makeLabReport(lab,scope,view).report.groups.length,2);
});
test("wildcard OR and dimension AND, no-match never falls back to all",()=>{
 const lab=loadLabReport(fixture([item(1),item(2,"DEMO BIM","demo_b","DEMO-PC2")]));
 assert.equal(makeLabReport(lab,{...scope,product:"*CAD;*BIM",user:"demo_a"},"programs").report.rows,1);
 assert.equal(makeLabReport(lab,{...scope,product:"Missing"},"programs").scope,null);
});
test("reject nonlab and duplicate lineage",()=>{
 for(const row of [item(1,"Actual"),{...item(1),authorization_context:"production"},{...item(1),value:0}])
  assert.throws(()=>loadLabReport(fixture([row])));
 assert.throws(()=>loadLabReport(fixture([item(1),item(1,"DEMO BIM")])));
});
test("reject out of range, invalid date span and mixed source",()=>{
 const lab=loadLabReport(fixture([item(1)]));
 assert.throws(()=>makeLabReport(lab,{...scope,from:"2026-10-31"},"programs"));
 const row=item(1);row.source.mapping_version="other";
 assert.throws(()=>loadLabReport(fixture([row])));
});

test("redacted synchronization status rejects nonfixture and unverified claims",async()=>{
 const {readLabSyncStatus}=await import("./lab-report-model.mjs");
 const s={scope:"synthetic-lab",production_ready:false,checkpoint:"2026-11-03",first_day:"2026-11-01",
  last_success:"2026-11-03T12:00:00.123456Z",last_attempt:"failed",covered_days:2,retained_process_rows:3,retained_utility_rows:4,
  last_process_event_utc:"2026-11-02T12:00:00.000000Z",source_completeness:"unverified",utility_time_zone:"unconfirmed",source_lag_seconds:null,last_error_category:"temporary_source"};
 assert.equal(readLabSyncStatus(JSON.stringify({...s,private:"do not display"})).last_attempt,"failed");
 assert.equal(readLabSyncStatus(JSON.stringify(s)).private,undefined);
 for(const v of [{...s,production_ready:true},{...s,covered_days:3},{...s,source_lag_seconds:0}])assert.throws(()=>readLabSyncStatus(JSON.stringify(v)));
});

test("license report only displays separate synthetic seats and preserves unknowns",async()=>{
 const {readLabLicenseReport}=await import("./lab-report-model.mjs");
 const row={product_id:1,name:"DEMO CAD",catalog_purchased:12,effective_capacity:10,entitlement_status:"known",
 forecast_status:"synthetic_scenario",valid_to:"2027-01-01",days_to_expiry:31,catalog_mismatch:true,support_due:null,
 days_known_365:365,days_known_183:183,observed_peak:10,annual_peak:10,half_year_peak:8,saturation_days:2,
 baseline_peak_30:8,baseline_upper_30:8,scenario_required:11,gap_annual:0,gap_scenario:1,headroom_annual:0,
 mean_daily_peak_load_pct:80.11,forecast_mae:0,forecast_rmse:0,trend_ratio_30_183:1,buffer_5pct:true};
 const report={scope:"synthetic-lab-license-report",data_mode:"fixture",production_ready:false,as_of:"2026-12-01",seat_source:"SESS-FLEX",rows:[row]};
 assert.equal(readLabLicenseReport(JSON.stringify(report)).rows[0].gap_scenario,1);
 assert.throws(()=>readLabLicenseReport(JSON.stringify({...report,seat_source:null})));
 assert.throws(()=>readLabLicenseReport(JSON.stringify({...report,rows:[{...row,gap_scenario:99}]})));
 assert.throws(()=>readLabLicenseReport(JSON.stringify({...report,rows:[{...row,days_known_365:364}]})));
 const unknown={...row,days_known_365:0,days_known_183:0,observed_peak:null,annual_peak:null,half_year_peak:null,saturation_days:null,
 baseline_peak_30:null,baseline_upper_30:null,scenario_required:null,gap_annual:null,gap_scenario:null,headroom_annual:null,
 mean_daily_peak_load_pct:null,forecast_mae:null,forecast_rmse:null,trend_ratio_30_183:null,buffer_5pct:false,forecast_status:"insufficient_evidence"};
 assert.equal(readLabLicenseReport(JSON.stringify({...report,seat_source:null,rows:[unknown]})).rows[0].gap_scenario,null);
});

test("bounded quality report keeps unknowns and rejects coverage or false status",async()=>{
 const {readLabQualityReport}=await import("./lab-report-model.mjs");
 const failed={status:"BLOCKED",rows:null,coverage:null,reason:"row_cap_exceeded"};
 const utility={status:"REVIEW",rows:2,coverage:null,declared_complete_source:false,stable_identity_declared:null,
  nulls:Object.fromEntries(["time","product","user","device","form","function","project","role","location","version","delta"].map(k=>[k,0])),
  checks:{invalid_markers:0,invalid_timestamp:0,offset_timestamp:0,outside_window:0,identical_utility_occurrences:1,delta_nonnumeric:0,utility_name_unmatched:null,utility_name_ambiguous:null},
  duration:null,identity:"unconfirmed",exact_repeat_is_duplicate:false,window_rows:2,days_without_observations:1,
  observed_day_counts:[{day:"2026-11-01",rows:2},{day:"2026-11-02",rows:0}],private:"not displayed"};
 const report={scope:"synthetic-lab-quality",production_ready:false,scan:"full_table_bounded",backend:"sqlite",
  start:"2026-11-01",end_exclusive:"2026-11-03",row_cap_per_table:100,status:"BLOCKED",sources:{catalog:failed,process:failed,utility},batch_plan:{status:"NOT RUN",row_cap_per_source:10,batches:[],oversized_days:[],source_completeness:"unverified"}};
 const r=readLabQualityReport(JSON.stringify(report));
 assert.equal(r.sources.utility.checks.identical_utility_occurrences,1);
 assert.equal(r.sources.utility.checks.utility_name_unmatched,null);
 assert.equal(r.sources.utility.private,undefined);
 for(const change of [{coverage:1},{exact_repeat_is_duplicate:true},{window_rows:1},{days_without_observations:0}]){
  assert.throws(()=>readLabQualityReport(JSON.stringify({...report,sources:{...report.sources,utility:{...utility,...change}}})));
 }
});
test("compatibility import exposes logical fields not raw source metadata",async()=>{
 const {readLabCompatReport}=await import("./lab-report-model.mjs");
 const source={status:"REVIEW",local_stable_key_declared:true,source_mapping_complete:true,local_declared_foreign_keys:1,local_mapped_fk_columns:1,
  source_foreign_keys:"NOT RUN",data_compatibility:"NOT RUN",fields:Object.fromEntries(["record_id","event_time","product","user","device"].map(k=>[k,{status:"REVIEW",reason:"value_domain_review",physical:"Secret"}]))};
 const report={scope:"synthetic-lab-compatibility",backend:"postgresql",production_ready:false,status:"NOT RUN",
  sources:{programs:source,utilities:{status:"NOT RUN",reason:"source_metadata_missing"}}};
 const r=readLabCompatReport(JSON.stringify(report));
 assert.equal(r.sources.programs.fields.user.physical,undefined);
 assert.throws(()=>readLabCompatReport(JSON.stringify({...report,production_ready:true})));
 assert.throws(()=>readLabCompatReport(JSON.stringify({...report,sources:{...report.sources,programs:{...source,local_stable_key_declared:false}}})));
 assert.throws(()=>readLabCompatReport(JSON.stringify({...report,sources:{...report.sources,programs:{...source,fields:{}}}})));
});

test("batch status only admits contiguous committed checkpoint and redacted progress",async()=>{
 const {readLabBatchStatus}=await import("./lab-report-model.mjs");
 const s={scope:"synthetic-lab-batch",production_ready:false,source_completeness:"unverified",status:"PAUSED",
  start:"2026-11-01",end_exclusive:"2026-11-03",checkpoint:"2026-11-02",batches_total:2,batches_completed:1,
  read_limit:10,retained_limit:100,process_rows:9,utility_rows:1,expected_process_rows:12,expected_utility_rows:3,
  elapsed_committed_ms:1000,committed_rows_per_second:10,last_attempt:"done",last_error_category:null,
  tasks:[{start:"2026-11-01",end_exclusive:"2026-11-02",process_rows:9,utility_rows:1,status:"done",attempts:1,private:"secret"},
         {start:"2026-11-02",end_exclusive:"2026-11-03",process_rows:3,utility_rows:2,status:"pending",attempts:0}]};
 const r=readLabBatchStatus(JSON.stringify(s));
 assert.equal(r.batches_completed,1);assert.equal(r.tasks[0].private,undefined);
 for(const change of [{checkpoint:"2026-11-03"},{status:"COMPLETE"},{process_rows:12},{committed_rows_per_second:99},{production_ready:true}]){
  assert.throws(()=>readLabBatchStatus(JSON.stringify({...s,...change})));
 }
 const blocked={...s,status:"BLOCKED",last_attempt:"failed",last_error_category:"plan_count_changed",tasks:[s.tasks[0],{...s.tasks[1],status:"failed",attempts:1}]};
 assert.equal(readLabBatchStatus(JSON.stringify(blocked)).last_error_category,"plan_count_changed");
});
