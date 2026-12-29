import test from "node:test";
import assert from "node:assert/strict";
import {createAnalyticsPool} from "./analytics-pool.mjs";

function fakeWorker({fail=false}={}){
 const w={terminated:false,postMessage(message){this.message=message},terminate(){this.terminated=true}};
 if(fail)w.crash=()=>w.onerror?.(new Error("worker crashed"));
 return w;
}
test("worker errors reject the job and pool continues with queued work",async()=>{
 const workers=[];const pool=createAnalyticsPool({size:1,makeWorker:()=>{const w=fakeWorker();workers.push(w);return w}});
 const failed=pool.run({from:"2026-01-01"},"users");
 const next=pool.run({from:"2026-01-02"},"computers");
 workers[0].onerror(new Error("simulated worker failure"));
 await assert.rejects(failed,/worker failed/i);
 assert.equal(workers.length,2);
 assert.equal(workers[1].message.view,"computers");
 workers[1].onmessage({data:{id:workers[1].message.id,report:{ok:true}}});
 assert.deepEqual((await next).report,{ok:true});
 pool.close();
});
test("stale worker messages cannot complete a newer job",async()=>{
 const workers=[];const pool=createAnalyticsPool({size:1,makeWorker:()=>{const w=fakeWorker();workers.push(w);return w}});
 const first=pool.run({},"users");const old=workers[0].message.id;
 pool.cancel();await assert.rejects(first,/cancelled/i);
 const second=pool.run({},"computers");const current=workers.at(-1).message.id;
 workers.at(-1).onmessage({data:{id:old,report:"stale"}});
 assert.equal(pool.stats().active,1);
 workers.at(-1).onmessage({data:{id:current,report:"current"}});
 assert.equal((await second).report,"current");pool.close();
});
test("queue has a hard bound independent of active worker",async()=>{
 const workers=[];const pool=createAnalyticsPool({size:1,makeWorker:()=>{const w=fakeWorker();workers.push(w);return w}});
 const jobs=[pool.run({},"users"),...Array.from({length:32},()=>pool.run({},"users"))];
 await assert.rejects(pool.run({},"users"),/queue full/i);
 pool.cancel();await Promise.allSettled(jobs);pool.close();
});

test("late error from cancelled worker cannot remove replacement",async()=>{const workers=[];const pool=createAnalyticsPool({size:1,makeWorker:()=>{const w=fakeWorker();workers.push(w);return w}});const a=pool.run({},"users");pool.cancel();await assert.rejects(a);const b=pool.run({},"computers");workers[0].onerror();assert.equal(pool.stats().workers,1);workers[1].onmessage({data:{id:workers[1].message.id,report:"ok"}});assert.equal((await b).report,"ok");pool.close()});
test("message deserialization failure rejects active job and recovers queued work",async()=>{
 const workers=[],pool=createAnalyticsPool({size:1,makeWorker:()=>{const w=fakeWorker();workers.push(w);return w}});
 const first=pool.run({},"users"),second=pool.run({},"programs");
 const rejected=assert.rejects(first,/Analytics worker failed/);
 workers[0].onmessageerror({});await rejected;
 assert.equal(workers.length,2);assert.equal(pool.stats().active,1);
 workers[0].onmessageerror({});assert.equal(pool.stats().active,1);
 workers[1].onmessage({data:{id:2,report:"next"}});assert.equal((await second).report,"next");
 pool.close();assert.deepEqual(pool.stats(),{active:0,queued:0,workers:0});
});
