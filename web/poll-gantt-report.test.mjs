import test from "node:test";
import assert from "node:assert/strict";
import {createReportFixture,buildReport} from "./report-model.mjs";
import {ganttDay} from "./poll-gantt.mjs";
const data=createReportFixture();
const first=data.metrics.find(r=>r.source.channel_id==="POLL"&&r.value>0);
const date=first.period.from.slice(0,10);
const base={channel:"POLL",product:"",user:"",device:"",from:date,to:date};
test("user-scoped report sessions contain only selected user's identities",()=>{
 const user=first.dimensions.user_id,report=buildReport(data,{...base,user},"users");
 assert.ok(report.usage.sessions.length>0);
 for(const s of report.usage.sessions)assert.equal(JSON.parse(s.identity)[1],user);
 const model=ganttDay(report.usage.sessions,date);
 assert.ok(model.totalLanes>0);
 assert.ok(model.lanes.every(x=>x.user===user));
});
test("computer-scoped report sessions contain only selected computer identities",()=>{
 const device=first.dimensions.device_id,report=buildReport(data,{...base,device},"computers");
 assert.ok(report.usage.sessions.length>0);
 for(const s of report.usage.sessions)assert.equal(JSON.parse(s.identity)[2],device);
 const model=ganttDay(report.usage.sessions,date);
 assert.ok(model.totalLanes>0);
 assert.ok(model.lanes.every(x=>x.device===device));
});
