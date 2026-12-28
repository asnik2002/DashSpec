import test from "node:test";
import assert from "node:assert/strict";
import {createGanttSelectionCache,applyGanttSelection} from "./poll-gantt-selection.mjs";
import {ganttRangeStats,ganttRangeExport,prepareGanttDay} from "./poll-gantt.mjs";
test("selection cache is keyed by snapshot and bounds; clear releases prior value",()=>{
 let calls=0;const cache=createGanttSelectionCache((m,a,b)=>({m,a,b,n:++calls}));const m={},n={};
 const x=cache.get(m,{from:5,to:10});assert.equal(cache.get(m,{from:5,to:10}),x);
 assert.notEqual(cache.get(m,{from:5,to:15}),x);assert.equal(calls,2);
 cache.get(n,{from:5,to:15});assert.equal(calls,3);
 assert.equal(cache.get(n,null),null);cache.get(n,{from:5,to:15});assert.equal(calls,4);
 cache.clear();cache.get(n,{from:5,to:15});assert.equal(calls,5);
});
test("grid selection clips and clears without touching lane nodes",()=>{
 const props=new Map(),classes=new Set(),grid={classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k)},style:{setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)}};
 applyGanttSelection(grid,{from:5,to:20},10,20);assert.deepEqual([...props.values()],["0%","50%"]);assert.ok(classes.has("gantt-has-selection"));
 applyGanttSelection(grid,{from:15,to:20},10,20);assert.deepEqual([...props.values()],["25%","25%"]);
 applyGanttSelection(grid,{from:0,to:10},10,20);assert.equal(props.size,0);assert.equal(classes.size,0);
 applyGanttSelection(grid,{from:15,to:20},10,20);applyGanttSelection(grid,null,10,20);assert.equal(props.size,0);
});
test("aggregated timestamp peaks match independent minute occupancy for deterministic random lanes",()=>{
 const date="2026-01-01",base=Date.parse(date+"T00:00:00Z"),rows=[];
 let state=12;const rand=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n};
 for(let lane=0;lane<45;lane++)for(let m=0;m<1440;){m+=5*rand(8);const len=5*(1+rand(12));if(m+len>1440)break;
 rows.push({identity:JSON.stringify(["P"+lane%7,"U"+lane,"D"+lane]),start:new Date(base+m*60000).toISOString(),end:new Date(base+(m+len)*60000).toISOString(),minutes:len,preliminary:rand(2)===0});m+=len}
 const model=prepareGanttDay(rows,date);
 for(const [from,to] of [[0,1440],[153,259],[5,10],[1439,1440]]){
  let minutes=0,preliminaryMinutes=0,intervals=0,identities=0;const total=new Uint32Array(to-from),products=new Map();
  for(const lane of model.lanes){let active=false;for(const s of lane.intervals){const a=Math.max(from,(s.startMs-base)/60000),b=Math.min(to,(s.endMs-base)/60000);if(b<=a)continue;active=true;intervals++;minutes+=b-a;if(s.preliminary)preliminaryMinutes+=b-a;if(!products.has(lane.product))products.set(lane.product,new Uint32Array(to-from));for(let m=a;m<b;m++){total[m-from]++;products.get(lane.product)[m-from]++}}if(active)identities++}
  const expected={from,to,minutes,preliminaryMinutes,intervals,identities,peakConcurrentIdentities:Math.max(...total),productPeaks:[...products].map(([product,arr])=>({product,peak:Math.max(...arr)})).sort((a,b)=>b.peak-a.peak||a.product.localeCompare(b.product))};
  assert.deepEqual(ganttRangeStats(model,from,to),expected);
 }
});

test("dense and sparse product deltas agree at clipped, touching and empty boundaries",()=>{
 const date="2026-01-01",base=Date.parse(date+"T00:00:00Z");
 const rows=Array.from({length:130},(_,i)=>({identity:JSON.stringify(["P"+i,"U"+i,"D"+i]),start:new Date(base).toISOString(),end:new Date(base+300000).toISOString(),minutes:5,preliminary:i%2===0}));
 rows.push({...rows[0],start:new Date(base+300000).toISOString(),end:new Date(base+600000).toISOString()});
 const model=prepareGanttDay(rows,date),stats=ganttRangeStats(model,4,6);
 assert.equal(stats.minutes,131);assert.equal(stats.intervals,131);assert.equal(stats.identities,130);assert.equal(stats.preliminaryMinutes,66);assert.equal(stats.peakConcurrentIdentities,130);
 assert.equal(stats.productPeaks.length,130);assert.ok(stats.productPeaks.every(x=>x.peak===1));
 assert.equal(ganttRangeStats(model,10,11).peakConcurrentIdentities,0);
});
test("selective exports match combined output, preserve clipping and validate bounds",()=>{
 const model=prepareGanttDay([{identity:JSON.stringify(["P","=U","D"]),start:"2026-01-01T00:00:00Z",end:"2026-01-01T00:10:00Z",minutes:10,preliminary:true}],"2026-01-01");
 const both=ganttRangeExport(model,2,7);
 assert.deepEqual(ganttRangeExport(model,2,7,"csv"),{csv:both.csv});
 assert.deepEqual(ganttRangeExport(model,2,7,"json"),{summary:both.summary});
 assert.equal(JSON.parse(both.summary).minutes,5);assert.ok(both.csv.includes("'=U"));
 for(const format of ["csv","json","both"])assert.throws(()=>ganttRangeExport(model,7,2,format));
 assert.throws(()=>ganttRangeExport(model,2,7,"bad"));
});
