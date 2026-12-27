// Run against a clean baseline checkout: node --expose-gc tools/benchmark-gantt-selection.mjs /path/to/baseline/web/poll-gantt.mjs
import {performance} from "node:perf_hooks";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import assert from "node:assert/strict";
import {preparePackedGantt,ganttRangeStats,ganttVisibleIntervals} from "../web/poll-gantt.mjs";
import {createGanttSelectionCache} from "../web/poll-gantt-selection.mjs";
const baseline=process.argv[2];if(!baseline)throw Error("Baseline poll-gantt.mjs required");
const old=await import(pathToFileURL(resolve(baseline)));
const counts=process.argv.slice(3).map(Number);const sizes=counts.length?counts:[10000,100000,1000000];
const summarize=a=>{const s=[...a].sort((x,y)=>x-y),n=s.length;return {mean:+(s.reduce((x,y)=>x+y,0)/n).toFixed(3),median:+s[Math.floor(n/2)].toFixed(3),p95:+s[Math.ceil(n*.95)-1].toFixed(3),worst:+s.at(-1).toFixed(3)}};
function sample(fn){const t=performance.now();fn();return performance.now()-t}
const results=[];
for(const count of sizes){
 global.gc?.();const base=Date.parse("2026-01-01T00:00:00Z"),lanes=Math.ceil(count/144),identities=Array.from({length:lanes},(_,i)=>JSON.stringify(["P"+i%20,"U"+i,"D"+i]));
 const starts=new Float64Array(count),ends=new Float64Array(count),identityIndex=new Uint32Array(count),flags=new Uint8Array(count);
 for(let i=0;i<count;i++){const seq=Math.floor(i/lanes),a=base+seq*600000;starts[i]=a;ends[i]=a+300000;identityIndex[i]=i%lanes;flags[i]=i%7===0?1:0}
 const model=preparePackedGantt({identities,starts,ends,identityIndex,flags},"2026-01-01","2026-01-01",undefined,"day");
 assert.equal(model.intervals,count);
 const windows=[[0,1440],[300,900],[721,781],[0,1440],[30,990]];const before=[],after=[],cached=[],scan=[],indexed=[];
 const cache=createGanttSelectionCache(ganttRangeStats);
 for(const [a,b] of windows){assert.deepEqual(ganttRangeStats(model,a,b),old.ganttRangeStats(model,a,b))}
 for(let i=0;i<10;i++){const [a,b]=windows[i%windows.length];const beforeFn=()=>old.ganttRangeStats(model,a,b),afterFn=()=>ganttRangeStats(model,a,b);
 if(i%2){after.push(sample(afterFn));before.push(sample(beforeFn))}else{before.push(sample(beforeFn));after.push(sample(afterFn))}
 cache.get(model,{from:a,to:b});cached.push(sample(()=>cache.get(model,{from:a,to:b})));
 const subset=model.lanes.slice(0,100),lo=base+720*60000,hi=lo+5*60000;
 const brute=()=>subset.map(l=>l.intervals.filter(s=>s.endMs>lo&&s.startMs<hi)),index=()=>subset.map(l=>ganttVisibleIntervals(l,lo,hi));
 assert.deepEqual(brute(),index());scan.push(sample(brute));indexed.push(sample(index));
 }
 results.push({count,lanes,iterations:10,before:summarize(before),after:summarize(after),cached:summarize(cached),scan:summarize(scan),indexed:summarize(indexed),rssMiB:+(process.memoryUsage().rss/1048576).toFixed(1)});
}
console.log(JSON.stringify({node:process.version,platform:process.platform,unit:"ms",fixture:"same-day nonoverlapping POLL sessions, 20 products, 5 windows",results},null,2));
