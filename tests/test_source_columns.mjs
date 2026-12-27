// Local fixture column settings and incoming device-rule regression.
import test from "node:test";
import assert from "node:assert/strict";
import {dataTables,defaultDevicePatterns,validateDevicePatterns,classifyDevice} from "../web/source-data.mjs";
import {demoDeviceName} from "../web/report-model.mjs";
import {defaultSourceProfile,validateSourceProfile,encodeSourceProfile,decodeSourceProfile,sourceColumnLayout,moveSourceColumn,sourceCellValue,sourceCellHighlight,sourceFormats,exportSourceCsv} from "../web/source-profile.mjs";
test("all source table profiles upgrade legacy local settings and round-trip independently",()=>{
 for(const key of Object.keys(dataTables)){
  const p=defaultSourceProfile(key),legacy={visible:p.visible.slice(0,2),size:25,query:{},sort:p.sort};
  const raw=JSON.stringify({kind:"dashspec-fixture-source-profile",schema:1,table:key,preferences:legacy});
  const upgraded=decodeSourceProfile(key,raw);assert.deepEqual(upgraded,{...p,...legacy});
  const current=encodeSourceProfile(key,upgraded);assert.equal(JSON.parse(current).schema,2);assert.deepEqual(decodeSourceProfile(key,current),upgraded);
  assert.notEqual(upgraded.columns, p.columns);
 }
});
test("pinned columns precede normal columns and offsets follow configured widths",()=>{
 const p=defaultSourceProfile("processes");p.visible=["time","user","cpu","product"];p.columns.cpu.pinned=true;p.columns.cpu.width=96;p.columns.user.pinned=true;p.columns.user.width=212;
 const layout=sourceColumnLayout("processes",p);
 assert.deepEqual(layout.map(c=>[c.id,c.left,c.width]),[["user",0,212],["cpu",212,96],["time",null,160],["product",null,160]]);
 assert.deepEqual(p.visible,["time","user","cpu","product"]);
 const moved=moveSourceColumn("processes",p,"cpu",-1);assert.deepEqual(sourceColumnLayout("processes",moved).map(c=>[c.id,c.left]),[["cpu",0],["user",96],["time",null],["product",null]]);
 p.visible=p.visible.filter(id=>id!=="user");assert.equal(sourceColumnLayout("processes",p)[0].left,0);
});
test("strict local profile validation rejects foreign, executable or incompatible column settings",()=>{
 const p=defaultSourceProfile("processes");
 for(const patch of [{width:63},{width:601},{width:101},{pinned:"true"},{format:"percent"},{highlight:"eval()"},{css:"url(x)"}]){
  const q=structuredClone(p);Object.assign(q.columns.user,patch);assert.throws(()=>validateSourceProfile("processes",q));
 }
 const q=structuredClone(p);q.columns.foreign=q.columns.user;assert.throws(()=>validateSourceProfile("processes",q));
 assert.throws(()=>validateSourceProfile("processes",{...p,density:"javascript:"}));
 assert.throws(()=>moveSourceColumn("processes",p,"foreign",1));assert.throws(()=>moveSourceColumn("processes",p,"time",2));
 assert.throws(()=>decodeSourceProfile("processes",JSON.stringify({kind:"dashspec-fixture-source-profile",schema:3,table:"processes",preferences:p})));
 assert.deepEqual(sourceFormats("coverage"),["text","integer","decimal","percent"]);assert.deepEqual(sourceFormats("user"),["text"]);
});
test("display formatting preserves null versus zero and does not invent units",()=>{
 const c={format:"percent"};assert.equal(sourceCellValue("coverage",.25,c,"en"),"25 %");assert.equal(sourceCellValue("cpu",25,c,"en"),"25 %");
 assert.equal(sourceCellValue("value",null,c,"en"),"—");assert.equal(sourceCellValue("value",0,c,"en"),"0");
 assert.equal(sourceCellValue("user","",c,"en"),"");assert.equal(sourceCellValue("value",1.23456,{format:"text"},"en"),"1.23456");assert.equal(sourceCellValue("value",1.23456,{format:"decimal"},"en"),"1.23");assert.equal(sourceCellValue("value",1.6,{format:"integer"},"en"),"2");
 assert.equal(sourceCellHighlight(0,{highlight:"zero"}),"zero");assert.equal(sourceCellHighlight(null,{highlight:"zero"}),"");assert.equal(sourceCellHighlight(null,{highlight:"missing"}),"missing");assert.equal(sourceCellHighlight(0,{highlight:"missing"}),"");assert.equal(sourceCellHighlight(-1,{highlight:"negative"}),"negative");
});
test("CSV uses rendered column order but preserves raw numbers and metadata",()=>{
 const key="processes",p=defaultSourceProfile(key);p.visible=["time","product","cpu"];p.columns.cpu.pinned=true;p.columns.cpu.format="percent";p.columns.product.highlight="missing";p.density="compact";
 const row={time:"2026-12-25T08:00:00Z",date:"2026-12-25",product:"Demo",cpu:12.345};
 const source={data_mode:"fixture",processes:[row]},report={data_mode:"fixture",business_day:"2026-12-26",metrics:[]},f={from:"2026-12-25",to:"2026-12-26",product:"",user:"",device:""};
 const lines=exportSourceCsv(source,report,key,f,{},p).trimEnd().split("\r\n");assert.match(lines[0],/"cpu","time","product"$/);assert.match(lines[1],/"12\.345","2026-12-25T08:00:00Z","Demo"$/);assert.match(lines[1],/"fixture","processes","POLL"/);assert.doesNotMatch(lines[1],/%/);
});
test("incoming fixture device patterns are configurable, priority-preserving and unknown stays unknown",()=>{
 const defaults=defaultDevicePatterns();assert.equal(classifyDevice("DEMO-SPID-PC07",defaults),"P&ID");assert.equal(classifyDevice("DEMO-SPPID-PC14",defaults),"P&ID");assert.equal(classifyDevice("DEMO-SPI-PC05",defaults),"SPI");assert.equal(classifyDevice("DEMO-CAD-PC01",defaults),"CAD");assert.equal(classifyDevice("DEMO-UNKNOWN-PC01",defaults),null);
 const legacy=validateDevicePatterns({CAD:[" cad ","CAD"],SPI:["spi"],"R&D":["spid"]});assert.deepEqual(legacy,{CAD:["CAD"],SPI:["SPI"],"P&ID":["SPID"]});assert.equal(classifyDevice("demo-spid-cad",legacy),"P&ID");
 for(let i=1;i<=48;i++)assert.ok(["P&ID","SPI","CAD"].includes(classifyDevice(demoDeviceName(i),defaults)));
 assert.throws(()=>validateDevicePatterns({CAD:[""],SPI:[],"P&ID":[]}));
});

test("source preferences controls save and apply to table cells in DOM call model",async()=>{
 const {renderSourcePreferences,renderSourceData,resetSourceControls}=await import("../web/source-ui.mjs");
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.style={};this.dataset={};this.attrs={};this.className="";this.classList={add:x=>{this.className+=" "+x},toggle:(x,on)=>{if(on)this.className+=" "+x},contains:x=>this.className.split(" ").includes(x)}}
  append(...nodes){for(const n of nodes){this.children.push(n);n.parent=this}} prepend(n){this.children.unshift(n);n.parent=this}
  replaceChildren(...nodes){this.children=[];this.append(...nodes)} setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(){} removeEventListener(){} querySelector(){return null}
  closest(q){for(let n=this;n;n=n.parent)if(q.startsWith(".")&&n.classList.contains(q.slice(1)))return n;return null}
 }
 const oldDoc=globalThis.document,oldStorage=globalThis.localStorage,store=new Map();
 globalThis.document={createElement:tag=>new Node(tag)};
 globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 const walk=(node,predicate)=>[...(predicate(node)?[node]:[]),...node.children.flatMap(n=>walk(n,predicate))];
 try{
  resetSourceControls();const settings=new Node("div");let applied=0;
  renderSourcePreferences(settings,"sources","en",()=>applied++);
  const cpu=walk(settings,n=>n.tag==="fieldset"&&n.children[0]?.textContent==="CPU, %")[0];
  assert.ok(cpu);const field=caption=>cpu.children.find(n=>n.tag==="label"&&n.textContent===caption).children[0];
  const width=field("Width, px");width.value="96";width.onchange();
  const pin=field("Pin left");pin.checked=true;pin.onchange();
  const fmt=field("Format");fmt.value="percent";fmt.onchange();
  const hl=field("Highlight");hl.value="zero";hl.onchange();
  walk(settings,n=>n.tag==="button"&&n.textContent==="Save table settings")[0].onclick();assert.equal(applied,1);
  const stored=decodeSourceProfile("processes",store.get("dashspec.fixture.source-table.v1.sources:processes"));assert.equal(stored.columns.cpu.width,96);assert.equal(stored.columns.cpu.pinned,true);
  const host=new Node("main"),f={from:"2026-12-25",to:"2026-12-26",product:"",user:"",device:""};
  renderSourceData(host,{data_mode:"fixture",processes:[{time:"2026-12-25T08:00:00Z",cpu:0}]},{data_mode:"fixture",business_day:"2026-12-26",metrics:[]},f,"en");
  const table=walk(host,n=>n.dataset.sourceTable==="true")[0],row=walk(table,n=>n.tag==="tbody")[0].children[0];
  const cell=row.children[0];assert.equal(cell.textContent,"0 %");assert.equal(cell.style.width,"96px");assert.equal(cell.style.left,"0px");assert.ok(cell.classList.contains("source-highlight-zero"));
 }finally{globalThis.document=oldDoc;globalThis.localStorage=oldStorage;resetSourceControls()}
});
