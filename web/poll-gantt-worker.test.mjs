import test from "node:test";
import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import {preparePackedGantt} from "./poll-gantt.mjs";

// Run the actual browser worker module behind a small Node message adapter.
// This checks the worker event loop and structured clone, not browser UI timing.
test("worker cancellation and replacement requests publish only the latest model", {timeout:15000}, async t=>{
 const url=new URL("./poll-gantt-worker.mjs",import.meta.url).href;
 const worker=new Worker(`
  const {parentPort}=require("node:worker_threads");
  globalThis.self={postMessage:value=>parentPort.postMessage(value)};
  import(${JSON.stringify(url)}).then(()=>{parentPort.on("message",data=>self.onmessage({data}));parentPort.postMessage({adapterReady:true})});
 `,{eval:true});
 t.after(()=>worker.terminate());
 const messages=[],waiters=new Set();
 worker.on("message",message=>{messages.push(message);for(const waiter of [...waiters])if(waiter.match(message)){waiters.delete(waiter);waiter.resolve(message)}});
 const waitFor=match=>new Promise(resolve=>{const hit=messages.find(match);if(hit)resolve(hit);else waiters.add({match,resolve})});
 await waitFor(m=>m.adapterReady);
 const count=50000,lanes=500,base=Date.parse("2026-01-01T00:00:00Z"),identities=Array.from({length:lanes},(_,i)=>JSON.stringify(["P","U"+i,"D"+i]));
 const starts=Float64Array.from({length:count},(_,i)=>base+Math.floor(i/lanes)*600000),ends=Float64Array.from(starts,x=>x+300000),identityIndex=Uint32Array.from({length:count},(_,i)=>i%lanes),flags=new Uint8Array(count);
 const packed={identities,starts,ends,identityIndex,flags};
 worker.postMessage({kind:"init",packed});assert.equal((await waitFor(m=>m.kind==="ready")).count,count);
 worker.postMessage({id:1,kind:"range",from:"2026-01-01",to:"2026-01-01"});
 await waitFor(m=>m.id===1&&m.progress);
 worker.postMessage({kind:"cancel"});
 worker.postMessage({id:2,kind:"day",from:"2026-01-02",to:"2026-01-02"});
 const result=await waitFor(m=>m.id===2&&(m.model||m.error));
 assert.equal(result.error,undefined);assert.deepEqual(result.model,preparePackedGantt(packed,"2026-01-02","2026-01-02",undefined,"day"));
 assert.equal(messages.some(m=>m.id===1&&m.model),false);
 worker.postMessage({id:3,kind:"day",from:"2026-01-01",to:"2026-01-01"});
 const next=await waitFor(m=>m.id===3&&(m.model||m.error));
 assert.equal(next.error,undefined);assert.equal(next.model.intervals,count);
 assert.equal(messages.some(m=>m.id===1&&m.model),false);
});
