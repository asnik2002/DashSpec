// Repeatable CPU-only fixture report benchmark, no SQL/API/browser or concurrency claim.
import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {createReportFixture,buildReport} from "../web/report-model.mjs";
import {indexFixtureData} from "../web/model.mjs";
const n=Number(process.argv[2]??100000);
if(!Number.isSafeInteger(n)||n<1||n>100000)throw Error("Use 1..100000 synthetic observations");
const base=createReportFixture(),poll=base.metrics.filter(r=>r.source.channel_id==="POLL"),metrics=[];
for(let i=0;i<n;i++){const r=poll[i%poll.length],batch=Math.floor(i/poll.length);metrics.push({...r,dimensions:{product_id:r.dimensions.product_id,user_id:r.dimensions.user_id+"-load"+batch,device_id:r.dimensions.device_id+"-load"+batch},source:{...r.source,source_record_refs:["fixture-load-"+i]}})}
const days=metrics.map(r=>r.period.from.slice(0,10)).sort();
const data=indexFixtureData({data_mode:"fixture",business_day:base.business_day,metrics}),filters={channel:"POLL",product:"",user:"",device:"",from:days[0],to:days.at(-1)};
const cases=[];
for(const view of ["programs","users","computers"]){const durations=[];for(let i=0;i<3;i++){const t=performance.now(),m=buildReport(data,filters,view);durations.push(performance.now()-t);assert.equal(m.rows,n);assert.equal(m.usage.deviceMinutes,n*5);assert.equal(m.groups.reduce((a,g)=>a+g.usage.deviceMinutes,0),n*5)}cases.push({view,first_build_ms:Math.round(durations[0]),cache_hits_ms:durations.slice(1).map(n=>Number(n.toFixed(3)))})}
console.log(JSON.stringify({data_mode:"fixture",scope:"in-process indexed fixture; one build per view with shared POLL sessions, then two cache hits",observations:n,filters,cases,sql_api_browser_concurrency:"NOT RUN"},null,2));
