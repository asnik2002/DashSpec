import test from "node:test";
import assert from "node:assert/strict";
import {createAgentFixture,createReportFixture} from "../web/report-model.mjs";
import {createSourceFixture,executiveSummary} from "../web/source-data.mjs";

const day=value=>new Date(value).toISOString().slice(0,10);
test("agent fixture spans 365 calendar days through its as-of date",()=>{
 const rows=createAgentFixture(),days=new Set(rows.map(r=>day(r.sample_time)));
 assert.equal([...days].length,365);
 assert.equal([...days].sort()[0],"2025-12-27");
 assert.equal([...days].sort().at(-1),"2026-12-26");
 assert.ok(rows.filter(r=>day(r.sample_time)==="2026-12-26").every(r=>new Date(r.sample_time).getUTCHours()<11));
});
test("source fixture has 365-day utility and synthetic license history",()=>{
 const source=createSourceFixture(),utilityDays=new Set(source.utilities.map(r=>day(r.time)));
 assert.equal(utilityDays.size,365);
 assert.equal(source.licenseSamples.length,83766);
 assert.equal(day(source.licenseSamples[0].time),"2025-12-27");
 assert.equal(day(source.licenseSamples.at(-1).time),"2026-12-26");
 assert.ok(source.licenseSamples.every(r=>r.source==="DEMO synthetic license sample"&&r.capacity>0&&r.used>=0&&r.used<=r.capacity));
 assert.ok(source.products.every(p=>p.status==="fixture-synthetic-entitlement"&&Number.isInteger(p.purchased)&&p.purchased>0));
});
test("report fixture spans 365 days and keeps the current day provisional",()=>{
 const report=createReportFixture();
 assert.equal(report.business_day,"2026-12-26");
 const dates=new Set(report.metrics.map(r=>day(r.period.from)));
 assert.equal(dates.size,365);
 assert.ok(report.metrics.filter(r=>day(r.period.from)==="2026-12-26").every(r=>r.day_status==="provisional"));
});

test("license analytics reports utilization, underuse and near-capacity without inferring from POLL",()=>{
 const report=createReportFixture(),source=createSourceFixture(),filters={channel:"POLL",product:"",user:"",device:"",from:"2025-12-27",to:"2026-12-26"};
 const summary=executiveSummary(report,source,filters);
 assert.ok(Number.isFinite(summary.cards[4]));assert.ok(Number.isFinite(summary.cards[8]));assert.ok(Number.isFinite(summary.licenseAverage));
 assert.ok(summary.licenseRanking.length>0);assert.ok(Array.isArray(summary.licenseUnderused));assert.ok(Array.isArray(summary.licenseNearCapacity));
 assert.ok(source.licenseSamples.some(r=>r.used===0));
});
