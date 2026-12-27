import test from "node:test";import assert from "node:assert/strict";import {createDataProvider} from "./enterprise-provider.mjs";
const args={start:"2026-01-01",end:"2026-02-01",mode:"test_database",token:"test"};
test("no implicit fallback",async()=>{const p=createDataProvider({request:async()=>({ok:false,status:503}),fixtureDaily:()=>{throw Error("fallback")}});await assert.rejects(p.daily(args),/503/)});
test("reject mixed mode",async()=>{const p=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"fixture",items:[],offset:0,has_more:false})})});await assert.rejects(p.daily(args),/Invalid response/)});
test("valid page",async()=>{const p=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"test_database",items:[],offset:0,has_more:false,page_revision:"a".repeat(64)})})});assert.equal((await p.daily(args)).data_mode,"test_database")});

test("test database continuation binds revision and refuses missing or changed tokens",async()=>{
 const revision="b".repeat(64);let url;
 const p=createDataProvider({request:async u=>{url=u;return {ok:true,json:async()=>({data_mode:"test_database",items:[],offset:100,has_more:false,page_revision:revision})}}});
 await assert.rejects(p.daily({...args,offset:100}),/revision/);
 await assert.rejects(p.daily({...args,offset:100,page_revision:"a".repeat(64)}),/revision/);
 assert.equal((await p.daily({...args,offset:100,page_revision:revision})).page_revision,revision);
 assert.equal(new URLSearchParams(url.split("?")[1]).get("page_revision"),revision);
});
test("HTTP conflict cannot fall back or continue",async()=>{
 const p=createDataProvider({request:async()=>({ok:false,status:409})});
 await assert.rejects(p.daily({...args,offset:100,page_revision:"a".repeat(64)}),/reload from first page/);
});
