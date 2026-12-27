// Synthetic source table selection and paging. No SQL or browser runtime.
import test from "node:test";
import assert from "node:assert/strict";
import {indexFixtureData} from "../web/model.mjs";
import {createSourceFixture,selectSourceRows,createSourcePager,tablePage,processColumns,utilityColumns,dataTables} from "../web/source-data.mjs";
import {defaultSourceProfile,exportSourceCsv} from "../web/source-profile.mjs";
const source=createSourceFixture(),report=indexFixtureData({data_mode:"fixture",business_day:"2026-12-26",metrics:[]});
const f={from:"2025-12-27",to:"2026-12-26",product:"",user:"",device:""};
const sort={key:"time",direction:-1};
test("immutable source selections scoped by global and local filters, source and report",()=>{
 const all=selectSourceRows(source,report,"utilities",f);
 assert.ok(all.length>40000);assert.ok(Object.isFrozen(all));assert.ok(Object.isFrozen(all[0]));
 assert.equal(selectSourceRows(source,report,"utilities",{...f}),all);
 const scoped=selectSourceRows(source,report,"utilities",f,{location:"DEMO-LOC-01",hour:"09"});
 assert.ok(scoped.length>0&&scoped.length<all.length);
 assert.ok(scoped.every(r=>r.location==="DEMO-LOC-01"&&r.time.slice(11,13)==="09"));
 assert.equal(selectSourceRows(source,report,"utilities",f,{hour:"09",location:"DEMO-LOC-01"}),scoped);
 const other=selectSourceRows(source,report,"utilities",{...f,user:"DEMO-U01"});
 assert.ok(other.every(r=>r.user==="DEMO-U01"));assert.notEqual(other,all);
 const next=indexFixtureData({data_mode:"fixture",business_day:"2026-12-25",metrics:[]});
 assert.notEqual(selectSourceRows(source,next,"utilities",f),all);
 assert.notEqual(selectSourceRows(createSourceFixture(),report,"utilities",f),all);
});
test("source cache eviction is bounded; reference and event channels stay separate",()=>{
 const first=selectSourceRows(source,report,"processes",f);
 for(const product of ["AutoCAD","Revit","Civil 3D","Inventor"])selectSourceRows(source,report,"processes",{...f,product});
 assert.notEqual(selectSourceRows(source,report,"processes",f),first);
 assert.deepEqual(selectSourceRows(source,report,"guard",f),[]);
 assert.deepEqual(selectSourceRows(source,report,"sessions",f),[]);
 assert.notEqual(selectSourceRows(source,report,"flex",f),selectSourceRows(source,report,"guard",f));
 assert.equal(selectSourceRows(source,report,"products",f),source.products);
});
test("page turns, jumps and page-size changes reuse one sort; filter and sort changes recalculate",()=>{
 const rows=selectSourceRows(source,report,"processes",f),pager=createSourcePager(rows,processColumns);
 for(const [page,size] of [[0,25],[1,25],[120,50],[999999,100],[0,200]]){
  assert.deepEqual(pager.page({},sort,page,size),tablePage(rows,processColumns,{},sort,page,size));
 }
 assert.equal(pager.calculations,1);
 const wanted={product:" AutoCAD ",event:"processseen"};
 assert.deepEqual(pager.page(wanted,sort,0,25),tablePage(rows,processColumns,wanted,sort,0,25));
 assert.equal(pager.calculations,2);
 pager.page({event:"PROCESSSEEN",product:"autocad"},sort,1,25);assert.equal(pager.calculations,2);
 const changed={key:"cpu",direction:1};
 assert.deepEqual(pager.page(wanted,changed,1,25),tablePage(rows,processColumns,wanted,changed,1,25));
 assert.equal(pager.calculations,3);
});
test("mutable inputs and unindexed reports never reuse stale sorted values",()=>{
 const mutable={...source,utilities:[{...source.utilities[0]}]},rows=selectSourceRows(mutable,report,"utilities",f),pager=createSourcePager(rows,utilityColumns);
 assert.equal(pager.page({utility:"updated"},sort,0,25).total,0);
 rows[0].utility="updated";
 assert.equal(pager.page({utility:"updated"},sort,0,25).total,1);assert.equal(pager.calculations,2);
 const raw={data_mode:"fixture",business_day:"2026-12-26",metrics:[]};
 assert.notEqual(selectSourceRows(source,raw,"utilities",f),selectSourceRows(source,raw,"utilities",f));
});
test("invalid controls cannot hit previous cache; pages do not mutate stored order",()=>{
 const rows=selectSourceRows(source,report,"utilities",f),pager=createSourcePager(rows,utilityColumns);
 const result=pager.page({},sort,0,25),before=result.rows[0];result.rows.reverse();result.rows.pop();
 assert.equal(pager.page({},sort,0,25).rows[0],before);
 for(const bad of [{...f,from:"2026-02-30"},{...f,from:"2026-12-26",to:"2026-01-01"}])assert.throws(()=>selectSourceRows(source,report,"utilities",bad));
 // An inherited property is not an own filter field for C-05 channel selection.
 assert.throws(()=>selectSourceRows(source,report,"guard",Object.create(f)));
 assert.throws(()=>pager.page({bogus:"x"},sort,0,25));
 assert.throws(()=>pager.page({},sort,-1,25));assert.throws(()=>pager.page({},sort,0,99));
 assert.throws(()=>pager.page({},{key:"time",direction:0},0,25));
 assert.equal(pager.calculations,1);
});
test("full CSV and concatenated page selections agree in count and order",()=>{
 const filters={...f,from:"2026-12-25",to:"2026-12-25"},rows=selectSourceRows(source,report,"utilities",filters),pager=createSourcePager(rows,utilityColumns);
 const p={...defaultSourceProfile("utilities"),query:{user:"DEMO-U"},sort,size:25},out=[];
 const first=pager.page(p.query,p.sort,0,p.size);
 for(let i=0;i<=first.last;i++)out.push(...pager.page(p.query,p.sort,i,p.size).rows);
 const csv=exportSourceCsv(source,report,"utilities",filters,{},p).trimEnd().split("\r\n").slice(1);
 assert.equal(csv.length,first.total);assert.equal(out.length,first.total);assert.ok(out.length>25);
 for(let i=0;i<out.length;i++)assert.ok(csv[i].includes('"'+out[i].time+'"'));
 assert.equal(pager.calculations,1);
});

test("immutable pager reuses full sorted order across searches; direction changes invalidate",()=>{
 const rows=selectSourceRows(source,report,"utilities",{...f,from:"2026-12-25"}),pager=createSourcePager(rows,utilityColumns);
 const order={key:"user",direction:1};
 pager.page({},order,0,25);
 for(const query of [{user:"DEMO-U01"},{user:"DEMO-U"},{utility:"PDF"},{}])assert.deepEqual(pager.page(query,order,0,25),tablePage(rows,utilityColumns,query,order,0,25));
 assert.equal(pager.sorts,1);
 const reverse={...order,direction:-1};assert.deepEqual(pager.page({},reverse,0,25),tablePage(rows,utilityColumns,{},reverse,0,25));assert.equal(pager.sorts,2);
});
