// Validate an external synthetic lab snapshot through the existing report kernel.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {indexFixtureData} from "../web/model.mjs";
import {buildReport} from "../web/report-model.mjs";

const [file,from,to]=process.argv.slice(2);
if(!file||!from||!to)throw Error("usage: node tools/lab_snapshot_check.mjs FIXTURE FROM TO (inclusive)");
const started=performance.now();
const data=indexFixtureData(JSON.parse(readFileSync(file,"utf8")));
const scope={channel:"POLL",product:"",user:"",device:"",from,to};
const expected=data.metrics.filter(r=>r.period.from.slice(0,10)>=from&&r.period.from.slice(0,10)<=to);
assert(expected.length>0 && expected.every(r=>r.source.channel_id==="POLL"&&r.definition_version==="fixture-poll-presence-v2"));
const reports={};
for(const view of ["programs","users","computers"]){
 const before=performance.now(),r=buildReport(data,scope,view);
 assert.equal(r.rows,expected.length);
 assert.equal(r.usage.sessions.reduce((n,s)=>n+s.minutes,0),expected.length*5);
 assert.equal(r.matrix.length,Math.min(12,r.groups.length));
 assert(r.matrix.every(row=>row.cells.length===r.days.length));
 reports[view]={rows:r.rows,groups:r.groups.length,gantt_sessions:r.usage.sessions.length,heatmap_rows:r.matrix.length,days:r.days.length,ms:Math.round(performance.now()-before)};
}
const products=[...new Set(expected.map(r=>r.dimensions.product_id))].slice(0,2);
const selected=buildReport(data,{...scope,product:products},"programs");
assert.equal(selected.rows,expected.filter(r=>products.includes(r.dimensions.product_id)).length);
assert.equal(buildReport(data,{...scope,channel:"SESS-FLEX"},"programs").rows,0);
console.log(JSON.stringify({status:"PASS",scope:"synthetic-lab",reports,multiselect_rows:selected.rows,license_rows:0,total_ms:Math.round(performance.now()-started)},null,2));
