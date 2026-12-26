// Repeatable CPU-only fixture report benchmark, no SQL/API/browser or concurrency claim.
import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {createReportFixture,buildReport} from "../web/report-model.mjs";
import {indexFixtureData} from "../web/model.mjs";
const n=Number(process.argv[2]??100000);
if(!Number.isSafeInteger(n)||n<1||n>100000)throw Error("Use 1..100000 synthetic observations");
const base=createReportFixture(),poll=base.metrics.filter(r=>r.source.channel_id==="POLL"),metrics=[];
for(let i=0;i<n;i++){const r=poll[i%poll.length],batch=Math.floor(i/poll.length);metrics.push({...r,dimensions:{product_id:r.dimensions.product_id,user_id:r.dimensions.user_id+"-load"+batch,device_id:r.dimensions.device_id+"-load"+batch},source:{...r.source,source_record_refs:["fixture-load-"+i]}})}
const data=indexFixtureData({data_mode:"fixture",business_day:base.business_day,metrics}),filters={channel:"POLL",product:"",user:"",device:"",from:"2026-10-28",to:"2026-12-26"};
const cases=[];
for(const view of ["programs","users","computers"]){const durations=[];for(let i=0;i<3;i++){const t=performance.now(),m=buildReport(data,filters,view);durations.push(performance.now()-t);assert.equal(m.rows,n);assert.equal(m.usage.deviceMinutes,n*5);assert.equal(m.groups.reduce((a,g)=>a+g.usage.deviceMinutes,0),n*5)}durations.sort((a,b)=>a-b);cases.push({view,median_ms:Math.round(durations[1]),min_ms:Math.round(durations[0]),max_ms:Math.round(durations[2])})}
console.log(JSON.stringify({data_mode:"fixture",scope:"in-process report model; three runs per view",observations:n,cases,sql_api_browser_concurrency:"NOT RUN"},null,2));
