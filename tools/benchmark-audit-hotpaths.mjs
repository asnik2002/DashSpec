// Compare the same operations on the pinned pre-audit snapshot and candidate.
// node --expose-gc tools/benchmark-audit-hotpaths.mjs /path/to/baseline/web
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createDimensionSearchIndex} from "../web/dimension-filters.mjs";
import {preparePackedGantt,ganttRangeExport} from "../web/poll-gantt.mjs";
if(!process.argv[2])throw Error("Baseline web directory required");
const old=await import(pathToFileURL(resolve(process.argv[2],"dimension-filters.mjs")));
const oldGantt=await import(pathToFileURL(resolve(process.argv[2],"poll-gantt.mjs")));
const timing=fn=>{const t=performance.now();fn();return performance.now()-t};
const summary=a=>{a.sort((x,y)=>x-y);return {median:a[Math.floor(a.length/2)],p95:a[Math.ceil(a.length*.95)-1]}};
function paired(a,b,n=12){const x=[],y=[];a();b();for(let i=0;i<n;i++){if(i%2){y.push(timing(b));x.push(timing(a))}else{x.push(timing(a));y.push(timing(b))}}return {before:summary(x),after:summary(y)}}
const results=[];
for(const count of [10000,100000,1000000]){
 global.gc?.();
 const rows=Array.from({length:count},(_,i)=>({value:String(i),text:(i%3?"CAD-":"REV-")+i}));
 const a=old.createDimensionSearchIndex(rows),b=createDimensionSearchIndex(rows),queries=["CAD-*3","REV-*4","CAD-*7|REV-*9"];
 for(const q of queries)assert.deepEqual(b.search(q),a.search(q));
 const sweep=index=>{for(const q of queries)index.search(q)};
 results.push({case:"cold wildcard same indexed catalogue",count,...paired(()=>sweep(a),()=>sweep(b))});
}
global.gc?.();
for(const count of [10000,100000]){
 const base=Date.parse("2026-01-01T00:00:00Z"),lanes=Math.ceil(count/144),identities=Array.from({length:lanes},(_,i)=>JSON.stringify(["P"+i%20,"U"+i,"D"+i]));
 const starts=Float64Array.from({length:count},(_,i)=>base+Math.floor(i/lanes)*600000),ends=Float64Array.from(starts,x=>x+300000),identityIndex=Uint32Array.from({length:count},(_,i)=>i%lanes),flags=new Uint8Array(count);
 const model=preparePackedGantt({identities,starts,ends,identityIndex,flags},"2026-01-01","2026-01-01",undefined,"day");
 for(const format of ["json","csv"]){const key=format==="json"?"summary":"csv";assert.equal(ganttRangeExport(model,0,1440,format)[key],oldGantt.ganttRangeExport(model,0,1440)[key]);
 results.push({case:"selective "+format+" export",count,...paired(()=>oldGantt.ganttRangeExport(model,0,1440)[key],()=>ganttRangeExport(model,0,1440,format)[key],6)})}
}
console.log(JSON.stringify({node:process.version,platform:process.platform,unit:"ms",results},null,2));
