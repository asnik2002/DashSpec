import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {prepareGanttDay,preparePackedGantt} from "../web/poll-gantt.mjs";
const counts=process.argv.slice(2).map(Number);const sizes=counts.length?counts:[1000000,2000000,5000000];
const base=Date.parse("2026-01-01T00:00:00Z"),laneCount=1000,mb=n=>Math.round(n/1048576*100)/100,results=[];
for(const count of sizes){
 if(!Number.isSafeInteger(count)||count<1||count>10000000)throw Error("Count must be 1..10000000");
 global.gc?.();const before=process.memoryUsage(),t0=performance.now();
 const identities=Array.from({length:laneCount},(_,i)=>JSON.stringify(["CAD"+(i%10),"U"+i,"PC"+i]));
 const starts=new Float64Array(count),ends=new Float64Array(count),identityIndex=new Uint32Array(count),flags=new Uint8Array(count);
 for(let i=0;i<count;i++){const lane=i%laneCount,seq=Math.floor(i/laneCount),a=base+seq*300000;starts[i]=a;ends[i]=a+300000;identityIndex[i]=lane;flags[i]=i%7===0?1:0}
 const packed={identities,starts,ends,identityIndex,flags},packedMs=performance.now()-t0;
 const t1=performance.now(),model=preparePackedGantt(packed,"2026-01-01","2026-01-01",undefined,"day"),calcMs=performance.now()-t1;
 assert.equal(model.lanes.length,Math.min(count,laneCount));assert.equal(model.intervals,Math.min(count,laneCount*288));
 const after=process.memoryUsage(),bufferBytes=starts.byteLength+ends.byteLength+identityIndex.byteLength+flags.byteLength;
 results.push({count,packedBuildMs:+packedMs.toFixed(2),nativeCalcMs:+calcMs.toFixed(2),lanes:model.lanes.length,outputIntervals:model.intervals,typedArrayMiB:mb(bufferBytes),heapUsedMiB:mb(after.heapUsed),rssMiB:mb(after.rss)});
}
const comparisons=[];
for(const count of [100000,500000]){
 const identities=Array.from({length:1000},(_,i)=>JSON.stringify(["CAD"+(i%10),"U"+i,"PC"+i])),rows=new Array(count),starts=new Float64Array(count),ends=new Float64Array(count),identityIndex=new Uint32Array(count),flags=new Uint8Array(count);
 for(let i=0;i<count;i++){const lane=i%1000,seq=Math.floor(i/1000),a=base+seq*300000,pre=i%7===0;starts[i]=a;ends[i]=a+300000;identityIndex[i]=lane;flags[i]=pre?1:0;rows[i]={identity:identities[lane],start:new Date(a).toISOString(),end:new Date(a+300000).toISOString(),minutes:5,preliminary:pre}}
 const t0=performance.now(),objectModel=prepareGanttDay(rows,"2026-01-01"),objectMs=performance.now()-t0;
 const t1=performance.now(),typedModel=preparePackedGantt({identities,starts,ends,identityIndex,flags},"2026-01-01","2026-01-01",undefined,"day"),typedMs=performance.now()-t1;
 assert.equal(objectModel.intervals,typedModel.intervals);assert.equal(objectModel.lanes.length,typedModel.lanes.length);
 comparisons.push({count,objectMs:+objectMs.toFixed(2),typedMs:+typedMs.toFixed(2),speedup:+(objectMs/typedMs).toFixed(2)});
}
console.log(JSON.stringify({node:process.version,platform:process.platform,gcExposed:typeof global.gc==="function",nativeResults:results,objectComparisons:comparisons},null,2));
