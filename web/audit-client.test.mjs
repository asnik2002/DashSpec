import test from "node:test";
import assert from "node:assert/strict";
import {auditAction,auditStatus} from "./audit-client.mjs";
test("only fixed anonymous action categories sent",async()=>{
 const calls=[];const f=async(...a)=>{calls.push(a);return{ok:true}};
 assert.equal(await auditAction("navigation",f),true);
 assert.equal(await auditAction("secret",f),false);
 assert.equal(calls.length,1);
 assert.equal(calls[0][1].body,'{"event":"navigation"}');
 assert.equal(await auditAction("voice_command",async()=>{throw Error()}),false);
});
test("status rejects unverified response formats",async()=>{
 assert.equal(await auditStatus(async()=>({ok:true,json:async()=>({enabled:true,healthy:true})})),null);
 assert.equal((await auditStatus(async()=>({ok:true,json:async()=>({enabled:true,healthy:true,identity:"unverified_local"})}))).healthy,true)
});
