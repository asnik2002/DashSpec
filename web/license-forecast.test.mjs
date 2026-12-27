import test from "node:test";
import assert from "node:assert/strict";
import {licenseForecast} from "./license-forecast.mjs";

const annual=(dailyPeaks)=>({poll:true,groups:[{name:"AutoCAD",dailyPeaks}]});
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
