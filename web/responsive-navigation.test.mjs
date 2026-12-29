import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createActivityStatus} from "./activity-status.mjs";
import {runSteps} from "./cooperative-work.mjs";
import {createAnalyticsPool} from "./analytics-pool.mjs";
import {buildComparison} from "./compare-report.mjs";
import {compare,indexFixtureData,indexFixtureDataAsync,filterRows} from "./model.mjs";
const fixture=JSON.parse(await readFile(new URL("./fixture.json",import.meta.url),"utf8"));
const filters={channel:"GUARD",product:"",user:"",device:"",from:"2026-12-01",to:"2026-12-26"};
test("cooperative runner yields to queued tasks, reports stages and preserves return",async()=>{
 let now=0,yields=0,progress=[];
 function* steps(){for(let i=0;i<600;i++){now++;yield i<300?"make":"validate"}return 42}
 assert.equal(await runSteps(steps(),{clock:()=>now,pause:async()=>{yields++},onProgress:p=>progress.push(p)}),42);
 assert.ok(yields>=4);assert.ok(progress.some(p=>p.phase==="make"));assert.ok(progress.some(p=>p.phase==="validate"));
});
test("async index preserves stable rows, matches sync and rejects bad evidence",async()=>{
 const a=indexFixtureData(structuredClone(fixture)),b=await indexFixtureDataAsync(structuredClone(fixture));
 for(const channel of ["POLL","GUARD","SESS-COUNT","SESS-FLEX"]){
  const scope={...filters,channel};
  assert.deepEqual(filterRows(a,scope),filterRows(b,scope));
 }
 const bad=structuredClone(fixture);bad.metrics.push(bad.metrics[0]);await assert.rejects(indexFixtureDataAsync(bad),/Invalid fixture/);
});
test("worker comparison retains complete filter count and bounded projection",()=>{
 const data=indexFixtureData(structuredClone(fixture)),scope=filters,other="SESS-COUNT",pairs=compare(data,scope,scope.channel,other);
 const result=buildComparison(data,scope,other);
 assert.equal(result.count,pairs.length);assert.equal(result.items.length,Math.min(300,pairs.length));
 const product=(pairs[0]?.left??pairs[0]?.right)?.dimensions.product_id;
 if(product){const selected=buildComparison(data,scope,other,[[1,product]]);assert.equal(selected.count,pairs.filter(x=>(x.left??x.right).dimensions.product_id.toLowerCase().includes(product.toLowerCase())).length)}
});
test("progress is interim and stale events cannot finish successor",async()=>{
 const workers=[],pool=createAnalyticsPool({size:1,makeWorker:()=>{const w={postMessage(m){this.m=m},terminate(){}};workers.push(w);return w}});
 const stages=[];const first=pool.run({},"programs",{onProgress:p=>stages.push(p.phase)});
 const w=workers[0];w.onmessage({data:{id:w.m.id,progress:{phase:"aggregate",processed:3,total:10}}});
 assert.equal(pool.stats().active,1);assert.deepEqual(stages,["aggregate"]);
 pool.cancel();await assert.rejects(first,/cancelled/);
 const second=pool.run({},"compare",{other:"GUARD"});const newer=workers[1];
 w.onmessage({data:{id:w.m.id,report:"stale"}});assert.equal(pool.stats().active,1);
 newer.onmessage({data:{id:newer.m.id,report:{count:0,items:[]}}});assert.equal((await second).report.count,0);pool.close()
});
test("footer status ownership and indeterminate/actual progress",()=>{
 const attrs=new Map(),status={setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)},progress={hidden:true,removeAttribute(k){delete this[k]}};
 let now=0;const activity=createActivityStatus({status,progress,clock:()=>now,setTimer:()=>1,clearTimer:()=>{}});
 const a=activity.begin("First");assert.ok(!progress.hidden);assert.equal(progress.value,undefined);
 a.update("Rows",4,10);assert.equal(progress.value,4);assert.equal(progress.max,10);
 const b=activity.begin("Second");a.finish("Stale");assert.match(status.textContent,/Second/);assert.equal(attrs.get("aria-busy"),"true");
 b.finish("Done");assert.match(status.textContent,/Done/);assert.equal(progress.hidden,true);assert.equal(attrs.has("aria-busy"),false);
});
test("settings switches reuse navigation nodes; comparison and source settings do not navigate",async()=>{
 const app=await readFile(new URL("./app.mjs",import.meta.url),"utf8"),css=await readFile(new URL("./style.css",import.meta.url),"utf8");
 assert.ok(app.includes('if(section.dataset.language!==lang||section.children.length!==options.length)'));
 assert.ok(app.includes('if($("helpDialog").open)renderHelp()'));
 assert.ok(!app.includes('if(view!==settingsTarget){showView(settingsTarget);return}'));
 assert.ok(app.includes('view==="compare"'));
 assert.ok(app.includes('await prepareView(v);if(token!==navigationToken)return'));
 assert.ok(css.includes('#settingsDialog .settings-main{overflow:auto;min-height:0;scrollbar-gutter:stable'));
});
