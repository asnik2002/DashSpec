// A/B against the unmodified baseline web directory. Synthetic inputs only.
// node --expose-gc tools/benchmark-filter-forecast.mjs /path/to/baseline/web
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {compileDimensionSearch,createDimensionSearchIndex} from "../web/dimension-filters.mjs";
import {licenseForecast} from "../web/license-forecast.mjs";
import {createSourceFixture,selectSourceRows,createSourcePager,utilityColumns} from "../web/source-data.mjs";
import {indexFixtureData} from "../web/model.mjs";
const baseline=process.argv[2];if(!baseline)throw Error("Baseline web directory required");
const load=name=>import(pathToFileURL(resolve(baseline,name)));
const oldFilter=await load("dimension-filters.mjs"),oldForecast=await load("license-forecast.mjs"),oldSource=await load("source-data.mjs"),oldModel=await load("model.mjs");
const sample=fn=>{const start=performance.now();fn();return performance.now()-start};
const stats=xs=>{const sorted=[...xs].sort((a,b)=>a-b);return {median:+sorted[Math.floor(xs.length/2)].toFixed(3),p95:+sorted[Math.ceil(xs.length*.95)-1].toFixed(3),mean:+(xs.reduce((a,b)=>a+b,0)/xs.length).toFixed(3),worst:+sorted.at(-1).toFixed(3)}};
function paired(before,after,n=7){const a=[],b=[];for(let i=0;i<n;i++)if(i%2){b.push(sample(after));a.push(sample(before))}else{a.push(sample(before));b.push(sample(after))}return {before:stats(a),after:stats(b)}}
const results=[];
for(const count of [10000,100000,1000000]){
 global.gc?.();const entries=Array.from({length:count},(_,i)=>({value:String(i),text:(i%3?"CAD-":"REV-")+i}));
 const query="CAD-*7|REV-*9";
 const scan=q=>{const match=oldFilter.compileDimensionSearch(q);return entries.filter(r=>match(r.text))};
 let index;const buildMs=sample(()=>{index=createDimensionSearchIndex(entries)});
 const matched=scan(query);assert.deepEqual(index.search(query).map(r=>r.value),matched.map(r=>r.value));
 const cold=paired(()=>{scan("REV-*4");scan("CAD-*3")},()=>{index.search("REV-*4");index.search("CAD-*3")},3);
 index.search(query);const warm=paired(()=>scan(query).slice(100,200),()=>index.search(query).slice(100,200));
 const match=compileDimensionSearch(query);assert.deepEqual(entries.filter(r=>match(r.text)).slice(0,3).map(r=>r.value),matched.slice(0,3).map(r=>r.value));
 results.push({case:"dimension search and page",count,matches:matched.length,buildMs:+buildMs.toFixed(3),coldTwoQueries:cold,warmPage:warm,rssMiB:+(process.memoryUsage().rss/1048576).toFixed(1)});
}
global.gc?.();
const products=Array.from({length:1000},(_,i)=>({product:"P"+i,purchased:50}));
const dates=Array.from({length:365},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
const annual={poll:true,groups:products.map((p,i)=>({name:p.product,dailyPeaks:dates.map((date,d)=>({date,peak:(i+d*7)%90,provisional:d===364}))}))};
const source={products};const before=()=>oldForecast.licenseForecast(annual,source,"2026-12-31"),after=()=>licenseForecast(annual,source,"2026-12-31");assert.deepEqual(after(),before());
results.push({case:"annual forecast",products:products.length,days:365,...paired(before,after,5)});
const report={data_mode:"fixture",business_day:"2026-12-26",metrics:[]},scope={from:"2025-12-27",to:"2026-12-26",product:"",user:"",device:""};
const originalRows=oldSource.selectSourceRows(oldSource.createSourceFixture(),oldModel.indexFixtureData(structuredClone(report)),"utilities",scope);
const rows=selectSourceRows(createSourceFixture(),indexFixtureData(report),"utilities",scope);
const sort={key:"user",direction:1},queries=[{user:"DEMO-U"},{user:"DEMO-U01"},{utility:"PDF"},{user:"DEMO-U02"},{}];
const oldPager=oldSource.createSourcePager(originalRows,oldSource.utilityColumns),pager=createSourcePager(rows,utilityColumns);
oldPager.page({},sort,0,25);pager.page({},sort,0,25);
const sweep=p=>queries.map(q=>p.page(q,sort,0,25));assert.deepEqual(sweep(pager),sweep(oldPager));
results.push({case:"source pager repeated searches",count:rows.length,...paired(()=>sweep(oldPager),()=>sweep(pager)),newSorts:pager.sorts});
console.log(JSON.stringify({node:process.version,platform:process.platform,unit:"ms",results},null,2));
