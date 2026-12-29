import test from "node:test";import assert from "node:assert/strict";import {createDataProvider} from "./enterprise-provider.mjs";
const windowRevision="c".repeat(64);
const args={start:"2026-01-01",end:"2026-02-01",mode:"test_database",token:"test"};
test("no implicit fallback",async()=>{const p=createDataProvider({request:async()=>({ok:false,status:503}),fixtureDaily:()=>{throw Error("fallback")}});await assert.rejects(p.daily(args),/503/)});
test("reject mixed mode",async()=>{const p=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"fixture",items:[],offset:0,has_more:false})})});await assert.rejects(p.daily(args),/Invalid response/)});
test("valid page",async()=>{const p=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"test_database",dimension:"programs",limit:100,window_revision:windowRevision,items:[],offset:0,has_more:false,page_revision:"a".repeat(64)})})});assert.equal((await p.daily(args)).data_mode,"test_database")});

test("test database continuation binds revision and refuses missing or changed tokens",async()=>{
 const revision="b".repeat(64);let url;
 const p=createDataProvider({request:async u=>{url=u;return {ok:true,json:async()=>({data_mode:"test_database",dimension:"programs",limit:100,window_revision:windowRevision,items:[],offset:100,has_more:false,page_revision:revision})}}});
 await assert.rejects(p.daily({...args,offset:100}),/revision/);
 await assert.rejects(p.daily({...args,offset:100,page_revision:"a".repeat(64)}),/revision/);
 assert.equal((await p.daily({...args,offset:100,page_revision:revision})).page_revision,revision);
 assert.equal(new URLSearchParams(url.split("?")[1]).get("page_revision"),revision);
});
test("HTTP conflict cannot fall back or continue",async()=>{
 const p=createDataProvider({request:async()=>({ok:false,status:409})});
 await assert.rejects(p.daily({...args,offset:100,page_revision:"a".repeat(64)}),/reload from first page/);
});

const catalogArgs={...args,dimension:"users",limit:1};
const catalogRevision="d".repeat(64);
const catalogResponse={data_mode:"test_database",dimension:"users",identity_kind:"observed_sql_id",offset:0,limit:1,has_more:true,items:[{id:17}],page_revision:catalogRevision,window_revision:windowRevision};
test("catalog continuation preserves token, rejects missing and mismatched revision",async()=>{
 let url;const provider=createDataProvider({request:async u=>{url=u;return {ok:true,json:async()=>({...catalogResponse,offset:1,items:[{id:19}],has_more:false})}}});
 await assert.rejects(provider.catalog({...catalogArgs,offset:1}),/revision/);
 await assert.rejects(provider.catalog({...catalogArgs,offset:1,page_revision:"b".repeat(64)}),/revision/);
 const result=await provider.catalog({...catalogArgs,offset:1,page_revision:catalogRevision});
 assert.equal(result.items[0].id,19);
 assert.equal(new URLSearchParams(url.split("?")[1]).get("page_revision"),catalogRevision);
});
test("catalog rejects malformed, duplicate, unordered IDs, false has_more and wrong scope",async()=>{
 for(const partial of [{items:[null]},{items:[{id:0}]},{items:[{id:17},{id:17}],limit:2},{items:[{id:19},{id:17}],limit:2},{items:[]},{dimension:"programs"},{limit:2},{page_revision:null}]){
  const provider=createDataProvider({request:async()=>({ok:true,json:async()=>({...catalogResponse,...partial})})});
  await assert.rejects(provider.catalog({...catalogArgs,limit:partial.items?.length===2?2:1}),/Invalid/);
 }
});
test("catalog conflict requires reload",async()=>{
 const provider=createDataProvider({request:async()=>({ok:false,status:409})});
 await assert.rejects(provider.catalog(catalogArgs),/reload from first page/);
});
test("daily rejects corrupt rows and inconsistent scope before rendering",async()=>{
 const row={slot_day:"2026-01-05",product_id:7,observations:12,unique_users:5,peak_users:3,generation:2};
 const base={data_mode:"test_database",dimension:"programs",offset:0,limit:100,has_more:false,page_revision:"a".repeat(64),window_revision:windowRevision,items:[row]};
 for(const partial of [{dimension:null},{limit:99},{has_more:true},{window_revision:null},{window_revision:"0".repeat(64)},{items:[{...row,slot_day:"2026-02-01"}]},{items:[{...row,observations:1.5}]},{items:[{...row,peak_users:6}]},{items:[{...row,generation:0}]},{items:[{...row,product_id:8}]},{items:[null]},{items:[row,row]},{items:[row,{...row,product_id:8,generation:3}]}]){
  const provider=createDataProvider({request:async()=>({ok:true,json:async()=>({...base,...partial})})});
  await assert.rejects(provider.daily({...args,window_revision:windowRevision,product_id:7}));
 }
 let url;
 const provider=createDataProvider({request:async u=>{url=u;return {ok:true,json:async()=>base}}});
 assert.equal((await provider.daily({...args,window_revision:windowRevision,product_id:7})).items[0].product_id,7);
 assert.equal(new URLSearchParams(url.split("?")[1]).get("window_revision"),windowRevision);
});

test("multi-ID filters admit only dense bounded lists and reject unselected response IDs",async()=>{
 const row={slot_day:"2026-01-05",product_id:9,observations:12,unique_users:5,peak_users:3,generation:2};
 const base={data_mode:"test_database",dimension:"programs",offset:0,limit:100,has_more:false,page_revision:"a".repeat(64),window_revision:windowRevision,items:[row]};
 let calls=0,url;
 const provider=createDataProvider({request:async u=>{calls++;url=u;return {ok:true,json:async()=>base}}});
 for(const ids of [[],Array(2),[7,,9],[7,null],[7,0],Array(101).fill(7)]){
  await assert.rejects(provider.daily({...args,product_id:ids}),/Invalid filter/);
 }
 assert.equal(calls,0);
 await provider.daily({...args,product_id:[9,7,9]});
 assert.equal(new URLSearchParams(url.split("?")[1]).get("product_id"),"7,9");
 await assert.rejects(provider.daily({...args,product_id:[1,7]}),/Invalid daily row/);
});

test("catalog adjacent pages reject repeated/reversed IDs, empty next page and invalid backward continuation",async()=>{
 const base={...catalogResponse,limit:1,items:[{id:17}]};
 let response=base;
 const p=createDataProvider({request:async()=>({ok:true,json:async()=>response})});
 const first=await p.catalog(catalogArgs);
 const next={...catalogArgs,offset:1,page_revision:catalogRevision,window_revision:windowRevision,adjacent_page:first};
 for(const items of [[{id:17}],[{id:16}],[]]){
  response={...base,offset:1,items,has_more:false};
  await assert.rejects(p.catalog(next),/boundary/);
 }
 response={...base,offset:1,items:[{id:19}],has_more:false};
 const second=await p.catalog(next);
 response={...base,has_more:false};
 await assert.rejects(p.catalog({...catalogArgs,page_revision:catalogRevision,adjacent_page:second}),/boundary/);
 response=base;
 assert.deepEqual((await p.catalog({...catalogArgs,page_revision:catalogRevision,adjacent_page:second})).items,[{id:17}]);
});

test("daily adjacent pages validate chronological ID order and same-day generation in both directions",async()=>{
 for(const [dimension,key,stats] of [
  ["programs","product_id",{unique_users:5,peak_users:3}],
  ["users","user_id",{unique_products:5,unique_devices:3}],
  ["computers","device_id",{unique_users:5,unique_products:3}]
 ]){
  const row={slot_day:"2026-01-05",[key]:7,observations:12,generation:2,...stats};
  const base={data_mode:"test_database",dimension,offset:0,limit:1,has_more:true,page_revision:"a".repeat(64),window_revision:windowRevision,items:[row]};
  let response=base;
  const p=createDataProvider({request:async()=>({ok:true,json:async()=>response})});
  const first=await p.daily({...args,dimension,limit:1});
  const next={...args,dimension,offset:1,limit:1,page_revision:base.page_revision,adjacent_page:first};
  for(const items of [[row],[{...row,[key]:6}],[{...row,[key]:8,generation:3}],[{...row,slot_day:"2026-01-04"}],[]]){
   response={...base,offset:1,has_more:false,items};
   await assert.rejects(p.daily(next),/boundary/);
  }
  response={...base,offset:1,has_more:false,items:[{...row,slot_day:"2026-01-06",[key]:1,generation:9}]};
  const second=await p.daily(next);
  response=base;
  assert.deepEqual((await p.daily({...args,dimension,limit:1,page_revision:base.page_revision,adjacent_page:second})).items,[row]);
  response={...base,items:[{...row,slot_day:"2026-01-07"}]};
  await assert.rejects(p.daily({...args,dimension,limit:1,page_revision:base.page_revision,adjacent_page:second}),/boundary/);
 }
});

test("adjacent page marker cannot be used across revision, gap or scope changes",async()=>{
 const first={...catalogResponse,limit:1};
 const d={...first,offset:1,items:[{id:19}],has_more:false};
 const p=createDataProvider({request:async()=>({ok:true,json:async()=>d})});
 for(const prev of [{...first,offset:5},{...first,dimension:"programs"},{...first,page_revision:"b".repeat(64)},{...first,window_revision:"e".repeat(64)}]){
  await assert.rejects(p.catalog({...catalogArgs,offset:1,page_revision:catalogRevision,adjacent_page:prev}),/boundary/);
 }
});
