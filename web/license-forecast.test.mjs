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
 assert.equal(row.purchased,40);
 assert.equal(row.purchaseSource,"synthetic");
 assert.equal(row.supportDue,11);
 assert.equal(row.actualGap,0);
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
 assert.equal(r.trendSplit,"2024-02-29");assert.equal(r.earlyMean,2);assert.equal(r.recentMean,4);assert.equal(r.trend,2);assert.equal(r.forecastTrend,2);assert.equal(r.forecast,8);
});
test("missing half or zero-to-positive baseline does not invent growth; known zero remains zero",()=>{
 const catalog={products:[{product:"AutoCAD",purchased:0,status:"active"}]};
 for(const history of [[{date:"2026-07-01",peak:3}],[{date:"2026-01-01",peak:0},{date:"2026-07-01",peak:3}]]){
  const [r]=licenseForecast(annual(history),catalog,"2026-12-31");assert.equal(r.annualMax,3);assert.equal(r.trend,null);assert.equal(r.forecast,null);assert.equal(r.saturatedDays,null);assert.equal(r.reserve,null);
 }
 const [r]=licenseForecast(annual([{date:"2026-01-01",peak:0},{date:"2026-07-01",peak:0}]),catalog,"2026-12-31");assert.equal(r.forecast,0);assert.equal(r.actualGap,0);
});
test("synthetic capacity has explicit provenance and applies reserve when threshold is met",()=>{
 const [r]=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:8,status:"fixture-synthetic-entitlement",supportDue:100}]},"2026-12-31");
 assert.equal(r.reserve,1.05);assert.equal(r.saturatedDays,2);assert.equal(r.supportDue,8);assert.equal(r.forecast,21);assert.equal(r.forecastGap,13);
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

test("support renewal below half: peak plus five percent, rounded up; half retains purchased",()=>{
 const catalog=n=>({products:[{product:"AutoCAD",purchased:40,status:"active"}]});
 let [r]=licenseForecast(annual([{date:"2026-01-01",peak:10},{date:"2026-09-01",peak:10}]),catalog(),"2026-12-31");
 assert.equal(r.supportDue,11);assert.equal(r.rentalRecommended,false);
 [r]=licenseForecast(annual([{date:"2026-01-01",peak:20},{date:"2026-09-01",peak:20}]),catalog(),"2026-12-31");
 assert.equal(r.supportDue,40);
});
test("monthly rental requires active dates within one calendar month",()=>{
 const catalog={products:[{product:"AutoCAD",purchased:48,status:"fixture-synthetic-entitlement"}]};
 let [r]=licenseForecast(annual([{date:"2026-09-02",peak:1},{date:"2026-09-23",peak:3}]),catalog,"2026-12-31");
 assert.equal(r.rentalRecommended,true);assert.equal(r.spanDays,22);
 [r]=licenseForecast(annual([{date:"2026-01-31",peak:1},{date:"2026-02-01",peak:1}]),catalog,"2026-12-31");
 assert.equal(r.rentalRecommended,false);
});

test("reported trend preserves declines while forecast factor remains conservative",()=>{const [r]=licenseForecast(annual([{date:"2026-01-01",peak:20},{date:"2026-07-01",peak:10}]),{products:[{product:"AutoCAD",purchased:30,status:"active"}]},"2026-12-31");assert.equal(r.trend,0.5);assert.equal(r.forecastTrend,1);assert.equal(r.forecast,20)});
test("actual peak above purchased capacity is flagged and never hidden",()=>{const [r]=licenseForecast(annual([{date:"2026-01-01",peak:12},{date:"2026-07-01",peak:12}]),{products:[{product:"AutoCAD",purchased:10,status:"active"}]},"2026-12-31");assert.equal(r.annualMax,12);assert.equal(r.overCapacity,true);assert.equal(r.actualGap,2)});

test("daily peak statistics exclude provisional and missing days",()=>{const [r]=licenseForecast(annual([{date:"2026-01-01",peak:0},{date:"2026-07-01",peak:4},{date:"2026-07-02",peak:99,provisional:true}]),{products:[{product:"AutoCAD",purchased:10}]},"2026-12-31");assert.equal(r.p95,4);assert.equal(r.meanPeak,2);assert.equal(r.coverage,2/365);assert.equal(r.freeSeats,6);assert.equal(r.idleDays,1);assert.equal(r.rentalConfidence,"limited");assert.equal(r.recommendation,"review-data")});
test("unique users are not inferred from daily peak statistics",()=>{const r=licenseForecast({poll:true,groups:[{name:"A",dailyPeaks:[]}]},{products:[{product:"A",purchased:5}]},"2026-12-31")[0];assert.equal(r.annualMax,null);assert.equal(r.coverage,0)});

test("genuinely absent purchased capacity stays unknown, not zero or synthetic entitlement",()=>{
 const [r]=licenseForecast(annual(days),{products:[{product:"AutoCAD",purchased:null,status:"fixture-synthetic-entitlement"}]},"2026-12-31");
 assert.equal(r.purchased,null);assert.equal(r.saturatedDays,null);assert.equal(r.reserve,null);assert.equal(r.supportDue,null);assert.equal(r.actualGap,null);assert.equal(r.forecastGap,null);
});

test("unsorted mixed-day peaks retain exact counters, percentile and date extrema",()=>{
 const history=[{date:"2026-09-21",peak:10},{date:"2026-01-05",peak:0},{date:"2026-09-02",peak:7},{date:"2026-09-30",peak:100,provisional:true},{date:"2026-02-01",peak:0}];
 const [r]=licenseForecast(annual(history),{products:[{product:"AutoCAD",purchased:7}]},"2026-12-31");
 assert.equal(r.p95,10);assert.equal(r.annualMax,10);assert.equal(r.provisionalPeak,100);
 assert.equal(r.activeDays,2);assert.equal(r.idleDays,2);assert.equal(r.saturatedDays,2);
 assert.equal(r.firstDate,"2026-09-02");assert.equal(r.lastDate,"2026-09-21");assert.equal(r.spanDays,20);assert.equal(r.rentalRecommended,true);
});
