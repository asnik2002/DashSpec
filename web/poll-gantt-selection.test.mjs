import test from "node:test";
import assert from "node:assert/strict";
import {createGanttSelectionCache,applyGanttSelection} from "./poll-gantt-selection.mjs";
import {ganttRangeStats,prepareGanttDay} from "./poll-gantt.mjs";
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
