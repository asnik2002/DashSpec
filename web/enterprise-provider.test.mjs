import test from "node:test";import assert from "node:assert/strict";import {createDataProvider} from "./enterprise-provider.mjs";
const args={start:"2026-01-01",end:"2026-02-01",mode:"test_database",token:"test"};
test("no implicit fallback",async()=>{const p=createDataProvider({request:async()=>({ok:false,status:503}),fixtureDaily:()=>{throw Error("fallback")}});await assert.rejects(p.daily(args),/503/)});
test("reject mixed mode",async()=>{const p=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"fixture",items:[],offset:0,has_more:false})})});await assert.rejects(p.daily(args),/Invalid response/)});
test("valid page",async()=>{const p=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"test_database",items:[],offset:0,has_more:false})})});assert.equal((await p.daily(args)).data_mode,"test_database")});
