import test from "node:test";import assert from "node:assert/strict";import {createReportFixture,buildReport} from "./report-model.mjs";import {indexFixtureData,filterRows} from "./model.mjs";
test("dimension indexes preserve scan results and report cache isolation",()=>{const raw=createReportFixture();const scopes=[{product:"AutoCAD",user:"",device:""},{product:"",user:"DEMO-U01",device:""},{product:"",user:"",device:"@contains:CAD"},{product:"",user:"",device:"DEMO-CAD-PC01"},{product:"missing",user:"",device:""}].map(f=>({...f,channel:"POLL",from:"2026-06-01",to:"2026-06-03"}));const expected=scopes.map(f=>filterRows(raw,f));indexFixtureData(raw);for(let i=0;i<scopes.length;i++)assert.deepEqual(filterRows(raw,scopes[i]),expected[i]);const a=buildReport(raw,scopes[0],"users"),b=buildReport(raw,scopes[0],"computers");assert.equal(buildReport(raw,scopes[0],"users"),a);assert.notEqual(a,b);assert.ok(Object.isFrozen(a));});

test("equivalent multi-selection scopes share report cache without accepting invalid scopes",()=>{
 const data=indexFixtureData({data_mode:"fixture",business_day:"2026-12-26",metrics:[]});
 const scope={channel:"POLL",from:"2026-12-22",to:"2026-12-23",product:["B","A"],user:"",device:""};
 const first=buildReport(data,scope,"programs");
 assert.equal(buildReport(data,{...scope,product:["A","B","A"]},"programs"),first);
 assert.throws(()=>buildReport(data,{...scope,user:[]},"programs"));
});
