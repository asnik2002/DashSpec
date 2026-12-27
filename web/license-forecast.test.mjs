import test from "node:test";
import assert from "node:assert/strict";
import {licenseForecast} from "./license-forecast.mjs";

const annual=(dailyPeaks)=>({poll:true,groups:[{name:"AutoCAD",dailyPeaks:dailyPeaks.map(d=>({provisional:false,...d}))}]});
const days=[
 {date:"2026-01-01",peak:2},{date:"2026-02-01",peak:2},{date:"2026-07-01",peak:4},
 {date:"2026-08-01",peak:4},{date:"2026-09-01",peak:10},{date:"2026-10-01",peak:10},
 {date:"2027-01-01",peak:99}
];
test("annual maximum, six-month trend, saturation reserve and purchase gaps",()=>{
 const [row]=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:8,status:"active"}]},"2026-12-31",2);
 assert.equal(row.annualMax,10);
 assert.equal(row.saturatedDays,2);
 assert.equal(row.forecast,21);
 assert.equal(row.actualGap,2);
 assert.equal(row.forecastGap,13);
 assert.equal(row.observedDays,6);
});
test("reserve threshold is configurable",()=>{
 const [row]=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:8,status:"active"}]},"2026-12-31",3);
 assert.equal(row.forecast,20);
});
test("synthetic purchase counts are never reported as real procurement",()=>{
 const [row]=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:40,status:"fixture-synthetic-entitlement"}]},"2026-12-31",2);
 assert.equal(row.purchased,null);
 assert.equal(row.actualGap,null);
 assert.equal(row.forecastGap,null);
});
test("software catalog entries without annual observations remain visible",()=>{
 const rows=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:8,status:"active"},{product:"Revit",purchased:4,status:"active"}]},"2026-12-31",2);
 assert.equal(rows.length,2);
 assert.equal(rows[1].annualMax,null);
 assert.equal(rows[1].forecast,null);
});

test("annual window excludes old and future dates and all provisional peaks",()=>{
 const history=[{date:"2025-12-31",peak:900},{date:"2026-01-01",peak:4},{date:"2026-07-01",peak:5},{date:"2026-12-31",peak:99,provisional:true},{date:"2027-01-01",peak:999}];
 const [r]=licenseForecast(annual(history),{products:[{product:"AutoCAD",purchased:5,status:"active"}]},"2026-12-31",2);
 assert.equal(r.annualMax,5);assert.equal(r.provisionalPeak,99);assert.equal(r.provisionalDays,1);assert.equal(r.observedDays,2);
 assert.equal(r.saturatedDays,1);assert.equal(r.reserve,1);assert.equal(r.forecast,7);assert.equal(r.periodFrom,"2026-01-01");
});
test("calendar split clamps to leap month end instead of rolling into March",()=>{
 const [r]=licenseForecast(annual([{date:"2024-02-28",peak:2},{date:"2024-02-29",peak:4},{date:"2024-08-30",peak:4}]),{products:[{product:"AutoCAD",purchased:5,status:"active"}]},"2024-08-31");
 assert.equal(r.trendSplit,"2024-02-29");assert.equal(r.earlyMean,2);assert.equal(r.recentMean,4);assert.equal(r.forecast,8);
});
test("missing half or zero-to-positive baseline does not invent growth; known zero remains zero",()=>{
 const catalog={products:[{product:"AutoCAD",purchased:0,status:"active"}]};
 for(const history of [[{date:"2026-07-01",peak:3}],[{date:"2026-01-01",peak:0},{date:"2026-07-01",peak:3}]]){
  const [r]=licenseForecast(annual(history),catalog,"2026-12-31");assert.equal(r.annualMax,3);assert.equal(r.trend,null);assert.equal(r.forecast,null);assert.equal(r.saturatedDays,null);assert.equal(r.reserve,null);
 }
 const [r]=licenseForecast(annual([{date:"2026-01-01",peak:0},{date:"2026-07-01",peak:0}]),catalog,"2026-12-31");assert.equal(r.forecast,0);assert.equal(r.actualGap,0);
});
test("synthetic or unknown capacity preserves unknown reserve and support instead of real payment",()=>{
 const [r]=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:8,status:"fixture-synthetic-entitlement",supportDue:100}]},"2026-12-31");
 assert.equal(r.reserve,null);assert.equal(r.saturatedDays,null);assert.equal(r.supportDue,null);assert.equal(r.forecast,20);assert.equal(r.forecastGap,null);
});
test("invalid dates, duplicate keys, missing maturity and unrepresentable estimates fail closed",()=>{
 const catalog={products:[{product:"AutoCAD",purchased:8,status:"active"}]};
 for(const d of ["2026-02-30","2026-13-01","2026-12-32"])assert.throws(()=>licenseForecast(annual(days),catalog,d));
 assert.throws(()=>licenseForecast(annual([{date:"2026-02-30",peak:2}]),catalog,"2026-12-31"));
 assert.throws(()=>licenseForecast(annual([days[0],days[0]]),catalog,"2026-12-31"));
 assert.throws(()=>licenseForecast({poll:true,groups:[{name:"AutoCAD",dailyPeaks:[days[0]]}]},catalog,"2026-12-31"));
 assert.throws(()=>licenseForecast(annual(days),{products:[catalog.products[0],catalog.products[0]]},"2026-12-31"));
 assert.throws(()=>licenseForecast(annual([{date:"2026-01-01",peak:1},{date:"2026-07-01",peak:Number.MAX_SAFE_INTEGER}]),catalog,"2026-12-31"));
});
