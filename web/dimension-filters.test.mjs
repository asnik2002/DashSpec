import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compileDimensionSearch,dimensionValues,dimensionPredicate,validDimension,normalizeFilterPreset,decodeFilterPresets} from "./dimension-filters.mjs";
import {filterRows,indexFixtureData,exportFixtureCsv,narrowFilters} from "./model.mjs";
import {buildReport} from "./report-model.mjs";
import {filterEvents} from "./source-data.mjs";
import {buildOverview} from "./overview-model.mjs";
import {prepareGanttRange,filterGanttLanes} from "./poll-gantt.mjs";
import {createDataProvider} from "./enterprise-provider.mjs";
const fixtures=()=>JSON.parse(readFileSync(new URL("./fixture.json",import.meta.url),"utf8"));
const scope={channel:"POLL",from:"2026-12-21",to:"2026-12-26",product:"",user:"",device:""};
test("wildcards, ranges, alternatives, literal punctuation and Unicode",()=>{
 for(const [q,v,expected] of [
 ["CAD","AutoCAD",true],["Auto*","AutoCAD",true],["*CAD","AutoCAD",true],["PC-??","PC-12",true],["PC-??","PC-123",false],["ANSYS;AutoCAD","autoCAD",true],["AVEVA*|Bentley*","Bentley MicroStation",true],["PC-[A-Z][0-9]","PC-a2",true],["PC-[A-Z][0-9]","PC-22",false],["[z-a]","[z-a]",true],["a.b*","aXb1",false],["*?","😀",true],["*","",true],[";|","abc",false],["*a".repeat(90)+"b","a".repeat(1000),false]])assert.equal(compileDimensionSearch(q)(v),expected,q);
});
test("canonical scopes preserve scalar and exact OR; reject empty or malformed arrays",()=>{
 assert.deepEqual(dimensionValues(["B","A","A"]),["A","B"]);
 for(const v of [[],[""],["A",null],0,{},undefined,null])assert.equal(validDimension(v),false);
 const match=dimensionPredicate(["PC1","@contains:CAD"],true);
 assert.ok(match("PC1")&&match("cad-02")&&!match("PC2"));
});
test("indexed and unindexed filtering agree; report and CSV use same subset",()=>{
 const raw=fixtures(),data=indexFixtureData(fixtures()),all=filterRows(raw,scope),products=[...new Set(all.map(r=>r.dimensions.product_id))],users=[...new Set(all.map(r=>r.dimensions.user_id))];
 const f={...scope,product:[products[0],products[1],"missing"],user:[users[0],"missing"]};
 const expected=all.filter(r=>f.product.includes(r.dimensions.product_id)&&f.user.includes(r.dimensions.user_id));
 const actual=filterRows(data,f);assert.deepEqual(actual,expected);assert.ok(actual.length);
 assert.equal(buildReport(data,f,"programs").rows,actual.length);
 assert.equal(exportFixtureCsv(data,f,1).trim().split("\r\n").length,actual.length+1);
 const next=narrowFilters(data,f,{product:actual[0].dimensions.product_id});assert.ok(filterRows(data,next).length<=actual.length);
 assert.throws(()=>narrowFilters(data,f,{product:""}));
});
test("source and overview use identical OR/AND semantics",()=>{
 const rows=[{product:"A",user:"U1",device:"CAD-1",time:"2026-12-26T09:00:00Z"},{product:"B",user:"U1",device:"PC2",time:"2026-12-26T09:05:00Z"},{product:"C",user:"U2",device:"PC2",time:"2026-12-26T09:05:00Z"}];
 const f={...scope,product:["A","B"],user:"U1",device:["@contains:CAD","PC2"]};
 assert.deepEqual(filterEvents(rows,f),rows.slice(0,2));assert.equal(buildOverview({data_mode:"fixture",products:rows,processes:rows,utilities:[]},f).selected[0],2);
});
test("Gantt intersects indexed union sets including computer groups",()=>{
 const rows=[["A","U1","CAD-1"],["B","U1","PC2"],["B","U2","PC2"]].map(id=>({identity:JSON.stringify(id),start:"2026-12-26T09:00:00Z",end:"2026-12-26T09:05:00Z",minutes:5,preliminary:false}));
 const model=prepareGanttRange(rows,"2026-12-26","2026-12-26");
 assert.equal(filterGanttLanes(model,{product:["A","B"],user:"U1",device:["@contains:CAD","PC2"]}).length,2);
});
test("preset validation stores canonical values and rejects bad scopes",()=>{
 const f=normalizeFilterPreset({...scope,product:["B","A","B"]});assert.deepEqual(f.product,["A","B"]);
 assert.deepEqual(decodeFilterPresets(JSON.stringify([{name:"Test",scope:f}])),[{name:"Test",scope:f}]);
 assert.throws(()=>decodeFilterPresets(JSON.stringify([{name:"Test",scope:{...f,user:[]}}])));
 assert.throws(()=>decodeFilterPresets(JSON.stringify([{name:"Test",scope:f},{name:"Test",scope:f}])));
});
test("test SQL request canonicalizes bounded numeric ID lists; rejects invalid IDs",async()=>{
 let url;const provider=createDataProvider({request:async u=>{url=u;return {ok:true,json:async()=>({data_mode:"test_database",dimension:"programs",limit:100,items:[],offset:0,has_more:false,page_revision:"a".repeat(64),window_revision:"b".repeat(64)})}}});
 const args={mode:"test_database",token:"test",start:"2026-12-21",end:"2026-12-26",product_id:[9,7,9],user_id:2};
 await provider.daily({...args,window_revision:"b".repeat(64)});assert.equal(new URLSearchParams(url.split("?")[1]).get("product_id"),"7,9");assert.equal(new URLSearchParams(url.split("?")[1]).get("window_revision"),"b".repeat(64));
 for(const v of [[],[0],[1,"2"],Array.from({length:101},(_,i)=>i+1)])await assert.rejects(provider.daily({...args,product_id:v}));
});

test("multi-ID daily response rejects out-of-scope rows and mixed window revision",async()=>{
 let ident=7,window="b".repeat(64);
 const provider=createDataProvider({request:async()=>({ok:true,json:async()=>({data_mode:"test_database",dimension:"programs",limit:100,items:[{slot_day:"2026-12-22",product_id:ident,observations:2,unique_users:1,peak_users:1,generation:1}],offset:0,has_more:false,page_revision:"a".repeat(64),window_revision:window})})});
 const args={mode:"test_database",token:"test",start:"2026-12-21",end:"2026-12-26",product_id:[7,9],window_revision:"b".repeat(64)};
 assert.equal((await provider.daily(args)).items[0].product_id,7);ident=8;await assert.rejects(provider.daily(args),/Invalid daily row/);
 ident=9;window="c".repeat(64);await assert.rejects(provider.daily(args),/Invalid window revision/);
});

test("specialized predicates preserve unrestricted, exact and mixed matching",()=>{
 assert.equal(dimensionPredicate("")(null),true);
 assert.equal(dimensionPredicate(["A","B"])("a"),false);
 assert.equal(dimensionPredicate(["A","B"])("B"),true);
 const match=dimensionPredicate(["@contains:CAD","@contains:REV","PC1"],true);
 for(const [value,expected] of [["cad-01",true],["rev-02",true],["PC1",true],["pc1",false],[null,false]])assert.equal(match(value),expected);
});
test("duplicate alternatives and all-star patterns preserve search semantics",()=>{
 for(const [q,v,expected] of [["CAD;cad;CAD","AutoCAD",true],["CAD;CAD","Revit",false],["***","",true],["no|**","😀",true],[";|","",false]])assert.equal(compileDimensionSearch(q)(v),expected);
});

test("catalogue normalization is snapshot-scoped and repeated pages reuse matches",async()=>{
 const {createDimensionSearchIndex}=await import("./dimension-filters.mjs");
 const entries=[{value:"1",text:"AutoCAD"},{value:"2",text:"КОМПАС-3D"},{value:"3",text:"PC-a2"}];
 const idx=createDimensionSearchIndex(entries);
 const first=idx.search("CAD|PC-[A-Z][0-9]");
 assert.deepEqual(first.map(r=>r.value),["1","3"]);
 assert.equal(idx.search(" cad|pc-[a-z][0-9] "),first);
 assert.ok(Object.isFrozen(first)&&Object.isFrozen(first[0]));
 entries[0].text="Revit";assert.equal(idx.search("revit").length,0);
 assert.equal(createDimensionSearchIndex(entries).search("revit").length,1);
 assert.equal(idx.search("компас").length,1);
});
test("multi-user indexed filtering preserves original ties, date order and mixed computer groups",()=>{
 const raw=fixtures(),base=raw.metrics.find(r=>r.source.channel_id==="POLL");
 raw.metrics=[];
 for(const [i,user] of ["Z","A","M","Z","A","Q"].entries()){
  const row=structuredClone(base),date=i<3?"2026-12-22":"2026-12-23";
  row.period.from=date+"T09:00:00.000Z";row.period.to=date+"T09:05:00.000Z";
  row.dimensions.user_id=user;row.dimensions.device_id=i%2?"CAD-1":"PC2";row.day_status="closed";
  raw.metrics.push(row);
 }
 const filters={...scope,user:["A","Z"],device:["@contains:CAD","PC2"]};
 const cases=[filters,{...filters,from:"2026-12-23"},{...filters,user:["Z","A","M"]},{...filters,device:"PC2"},{...filters,user:["missing"]}];
 const expected=cases.map(f=>filterRows(raw,f));indexFixtureData(raw);
 cases.forEach((f,i)=>assert.deepEqual(filterRows(raw,f),expected[i]));
 assert.deepEqual(expected[0].map(r=>r.dimensions.user_id),["Z","A","Z","A"]);
});

test("single-star fast path preserves whole-string, overlap and Unicode semantics",()=>{
 for(const [q,value,want] of [["ab*bc","abc",false],["ab*bc","abbc",true],["abc*","ABCD",true],["*abc","xABC",true],["a*b","a😀b",true],["a*b","a😀bc",false],["a*b|c*d","cXd",true],["a**b","a😀b",true],["😀*b","😀xb",true],["a?*b","a😀b",true],["a*[0-9]","ax2",true],["a.b*","a.bZ",true]])assert.equal(compileDimensionSearch(q)(value),want,q);
});
