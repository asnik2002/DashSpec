// CPU-only fixture pager benchmark. No browser, SQL or real source data.
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {indexFixtureData} from "../web/model.mjs";
import {createSourceFixture,selectSourceRows,createSourcePager,tablePage,processColumns} from "../web/source-data.mjs";
const source=createSourceFixture(),report=indexFixtureData({data_mode:"fixture",business_day:"2026-12-26",metrics:[]});
const filters={from:"2025-12-27",to:"2026-12-26",product:"",user:"",device:""};
const rows=selectSourceRows(source,report,"processes",filters),sort={key:"time",direction:-1},query={};
const offsets=Array.from({length:40},(_,i)=>i*5),size=50;
const bench=fn=>{const start=performance.now(),value=fn();return [Number((performance.now()-start).toFixed(3)),value]};
const pager=createSourcePager(rows,processColumns),[first]=bench(()=>pager.page(query,sort,0,size));
const [uncached,oldPages]=bench(()=>offsets.map(i=>tablePage(rows,processColumns,query,sort,i,size)));
const [cached,newPages]=bench(()=>offsets.map(i=>pager.page(query,sort,i,size)));
assert.deepEqual(oldPages,newPages);assert.equal(pager.calculations,1);
console.log(JSON.stringify({mode:"fixture CPU-only",rows:rows.length,pages:offsets.length,size,first_ms:first,repeated_uncached_ms:uncached,repeated_cached_ms:cached,calculations:pager.calculations,identical:true}));
