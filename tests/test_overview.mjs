import test from "node:test";
import assert from "node:assert/strict";
import {buildOverview,threeMonthRange} from "../web/overview-model.mjs";
const p=(product,user,device,time)=>({product,user,device,time});
const source={data_mode:"fixture",products:[{product:"CAD"},{product:"Other"}],processes:[
p("CAD","U","PC","2026-12-26T08:05:00Z"),p("CAD","U","VDI","2026-12-26T08:05:00Z"),p("Other","V","PC","2026-12-26T08:05:00Z"),p("CAD","U","PC","2026-12-27T00:00:00Z")],
utilities:[{...p("CAD","U","PC","2026-12-26T10:00:00Z"),utility:"Export"},{...p("Other","U","PC","2026-12-26T10:00:00Z"),utility:"Check"}]};
const f={from:"2026-12-26",to:"2026-12-26",product:"",user:"",device:""};
test("overview uses interval start across midnight and unions parallel PC/VDI",()=>{
 const r=buildOverview(source,f);assert.deepEqual(r.records,[4,2]);assert.deepEqual(r.selected,[4,2]);assert.deepEqual(r.provisional,[4,2]);assert.deepEqual(r.peaks,[3,2,2,2]);assert.deepEqual(r.top[0][0],["CAD",.25]);assert.deepEqual(r.top[1][0],["U",2/12]);assert.deepEqual(r.options[0],["CAD","Other"]);
});
test("overview filters both sources by product and does not change historical totals",()=>{
 const r=buildOverview(source,{...f,product:"CAD"});assert.deepEqual(r.selected,[3,1]);assert.deepEqual(r.top[3],[["Export",1]]);assert.deepEqual(r.totals,[2,2,2,2]);assert.deepEqual(r.records,[4,2]);
 const absent=buildOverview(source,{...f,product:"Unknown"});assert.deepEqual(absent.peaks,[null,null,null,null]);assert.deepEqual(absent.active,[0,0,0,0]);
});
test("overview rejects invalid date, non-fixture input and duplicate observation",()=>{
 assert.throws(()=>buildOverview(source,{...f,from:"2026-12-32"}));assert.throws(()=>buildOverview({...source,data_mode:"real"},f));assert.throws(()=>buildOverview({...source,processes:[source.processes[0],source.processes[0]]},f));
});
test("three calendar months clamp month-end, not a fixed 90 days",()=>{
 assert.deepEqual(threeMonthRange(new Date("2026-12-27T12:00:00Z")),{from:"2026-09-27",to:"2026-12-27"});assert.deepEqual(threeMonthRange(new Date("2024-05-31T12:00:00Z")),{from:"2024-02-29",to:"2024-05-31"});assert.throws(()=>threeMonthRange(new Date(NaN)));
});
import {readFileSync} from "node:fs";
import {indexFixtureData} from "../web/model.mjs";
import {buildReport} from "../web/report-model.mjs";
test("report cache requires validated index and prevents callers corrupting cached result",()=>{
 const fixture=JSON.parse(readFileSync(new URL("../web/fixture.json",import.meta.url)));
 const rows=fixture.metrics.filter(r=>r.source.channel_id==="POLL"&&r.value!==null).slice(0,2);
 const scope={...f,channel:"POLL",from:"2026-12-21",to:"2026-12-26"};
 const partiallyFrozen={...fixture,metrics:Object.freeze([Object.freeze({...rows[0],period:Object.freeze(rows[0].period)}),rows[1]])};
 const first=buildReport(partiallyFrozen,scope,"programs");rows[1].value+=10;
 const next=buildReport(partiallyFrozen,scope,"programs");assert.notEqual(first.total.mean,next.total.mean);
 const indexed=indexFixtureData({...fixture,metrics:structuredClone(rows)}),cached=buildReport(indexed,scope,"programs");assert.equal(buildReport(indexed,scope,"programs"),cached);
 assert.throws(()=>{cached.total.mean=999});assert.throws(()=>cached.groups.push({}));assert.throws(()=>cached.matrix[0].cells[0].count=999);
});
