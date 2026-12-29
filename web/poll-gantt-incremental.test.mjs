import test from "node:test";
import assert from "node:assert/strict";
import {appendPackedGantt} from "./poll-gantt-incremental.mjs";
const pack=(records)=>{const identities=[...new Set(records.map(x=>x.identity))],lookup=new Map(identities.map((x,i)=>[x,i]));return {identities,starts:new Float64Array(records.map(x=>x.start)),ends:new Float64Array(records.map(x=>x.end)),identityIndex:new Uint32Array(records.map(x=>lookup.get(x.identity))),flags:new Uint8Array(records.map(x=>x.flag??0))}};
const base=pack([{identity:"A",start:300000,end:600000},{identity:"B",start:600000,end:900000}]);
test("append preserves old rows and adds new identities",()=>{const d=pack([{identity:"C",start:900000,end:1200000}]);const r=appendPackedGantt(base,d);assert.equal(r.previousCount,2);assert.equal(r.count,3);assert.deepEqual(r.changedIdentities,["C"]);assert.equal(r.packed.identities[r.packed.identityIndex[2]],"C")});
test("append remaps identities already present in base dictionary",()=>{const d=pack([{identity:"B",start:900000,end:1200000},{identity:"A",start:1200000,end:1500000}]);const r=appendPackedGantt(base,d);assert.deepEqual(r.changedIdentities,["B","A"]);assert.deepEqual([...r.packed.identityIndex],[0,1,1,0]);assert.equal(r.packed.identities.length,2)});
test("append returns new arrays without mutating base or delta",()=>{const d=pack([{identity:"C",start:900000,end:1200000}]);const r=appendPackedGantt(base,d);assert.notEqual(r.packed.starts,base.starts);assert.equal(base.starts.length,2);assert.equal(d.starts.length,1)});
test("append empty delta retains count and increments generation",()=>{const r=appendPackedGantt(base,pack([]));assert.equal(r.count,2);assert.equal(r.generation,1)});
test("append rejects invalid timestamps, identity indexes, flags and array shapes",()=>{assert.throws(()=>appendPackedGantt(base,{...pack([]),ends:new Float64Array(1)}));assert.throws(()=>appendPackedGantt(base,pack([{identity:"C",start:600001,end:900000}])));assert.throws(()=>appendPackedGantt(base,{...pack([{identity:"C",start:900000,end:1200000}]),identityIndex:new Uint32Array([9])}));assert.throws(()=>appendPackedGantt(base,{...pack([{identity:"C",start:900000,end:1200000}]),flags:new Uint8Array([2])}))});
test("append rejects malformed existing base records",()=>{const bad={...base,identityIndex:new Uint32Array([9,1])};assert.throws(()=>appendPackedGantt(bad,pack([])))});

test("generation increases monotonically across repeated appends",()=>{const a=appendPackedGantt(base,pack([]));const b=appendPackedGantt(a.packed,pack([]));assert.equal(a.generation,1);assert.equal(b.generation,2);assert.equal(b.packed.generation,2)});

test("append rejects unsafe generation and malformed existing dictionary before buffer copy",()=>{
 const delta=pack([{identity:"C",start:900000,end:1200000}]);
 for(const generation of [-1,1.5,"1",NaN,Number.MAX_SAFE_INTEGER])assert.throws(()=>appendPackedGantt({...base,generation},delta),/Invalid Gantt generation/);
 for(const identity of [null,{}, "x".repeat(4097)])assert.throws(()=>appendPackedGantt({...base,identities:[identity,"B"]},delta),/Invalid Gantt identity/);
 assert.throws(()=>appendPackedGantt({...base,identities:new Array(2)},delta),/Invalid Gantt identity/);
 assert.deepEqual([...base.starts],[300000,600000]);assert.deepEqual([...delta.starts],[900000]);
});
test("append reports exact changed UTC window at midnight and retains source buffers",()=>{
 const before=Date.parse("2026-12-26T23:55:00Z"),midnight=before+300000;
 const p=pack([{identity:"A",start:before-300000,end:before}]);
 const d=pack([{identity:"A",start:before,end:midnight}]);
 const r=appendPackedGantt(p,d);
 assert.deepEqual(r.changedWindow,{from:"2026-12-26",to:"2026-12-26"});
 assert.equal(r.previousCount,1);assert.equal(r.count,2);assert.equal(p.starts.length,1);
});
