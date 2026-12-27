import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {prepareGanttRange,pageGanttRange,ganttDisplayBins} from "../web/poll-gantt.mjs";
const sizes=process.argv.slice(2).map(Number);
const counts=sizes.length?sizes:[10000,100000,500000,1000000];
const base=Date.parse("2026-01-01T00:00:00Z"),step=300000,lanes=100;
const mb=n=>Math.round(n/1048576*100)/100;
const report=[];
for(const count of counts){
 if(!Number.isSafeInteger(count)||count<1||count>1000000)throw Error("Count must be 1..1000000");
 global.gc?.();
 const before=process.memoryUsage(),t0=performance.now();
 const sessions=Array.from({length:count},(_,i)=>{const k=i%lanes,slot=Math.floor(i/lanes)*2,start=base+slot*step;return {identity:JSON.stringify(["P"+k%10,"U"+k,"PC"+k]),start:new Date(start).toISOString(),end:new Date(start+step).toISOString(),minutes:5,preliminary:i%7===0}});
 const t1=performance.now(),model=prepareGanttRange(sessions,"2026-01-01","2026-12-31"),t2=performance.now();
 assert.equal(model.intervals,count);
 const page=pageGanttRange(model,{size:25}),t3=performance.now();
 let bins=0;for(const lane of page.lanes){const b=ganttDisplayBins(lane,model);bins+=b.length;assert.ok(Math.abs(b.reduce((s,x)=>s+x.minutes,0)-lane.intervals.length*5)<1e-5)}
 const t4=performance.now();for(const lane of page.lanes)ganttDisplayBins(lane,model);const t5=performance.now(),after=process.memoryUsage();
 report.push({count,lanes:model.lanes.length,bins,generationMs:t1-t0,prepareMs:t2-t1,pageMs:t3-t2,binsMs:t4-t3,cachedBinsMs:t5-t4,heapDeltaMiB:mb(after.heapUsed-before.heapUsed),rssMiB:mb(after.rss)});
}
console.log(JSON.stringify({node:process.version,platform:process.platform,gcExposed:typeof global.gc==="function",results:report},null,2));
