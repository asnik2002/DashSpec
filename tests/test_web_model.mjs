import {licenseForecast} from "../web/license-forecast.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {defaultSettings,validateSettings,effectiveSettings,publish,rollback,decodeHistory,parseFixtures,filterRows,summary,compare,paginate,histogram,ecdf,boxSummary} from "../web/model.mjs";
const catalog=JSON.parse(readFileSync(new URL("../web/catalog.json",import.meta.url),"utf8"));
const data=parseFixtures(JSON.parse(readFileSync(new URL("../web/fixture.json",import.meta.url),"utf8")));
const f={channel:"POLL",product:"fixture-CAD-A",user:"",device:"",from:"2026-12-21",to:"2026-12-26"};
test("119 ordered entries and explicit unsupported",()=>{assert.equal(catalog.length,119);assert.equal(new Set(catalog.map(x=>x.id)).size,119);assert.equal(catalog.filter(x=>x.status==="fixture-renderer").length,97);assert.equal(catalog.filter(x=>x.status==="technical-renderer").length,22);assert.equal(catalog.find(x=>x.id==="c26").status,"technical-renderer")});
test("zero and unknown separate, today provisional",()=>{const rows=filterRows(data,f);assert.equal(rows.length,6);assert.equal(rows[2].value,0);assert.equal(rows[3].value,null);assert.equal(summary(rows).known,5);assert.equal(summary(rows).provisional,1)});
test("scoped filter, no source addition",()=>{assert.equal(filterRows(data,{...f,channel:"GUARD"}).every(x=>x.source.channel_id==="GUARD"),true);assert.equal(filterRows(data,{...f,user:"not-present"}).length,0)});
test("reject invalid range",()=>assert.throws(()=>filterRows(data,{...f,from:"2026-12-27"})));
test("only compatible channel pairs have delta",()=>{assert.equal(compare(data,f,"POLL","GUARD").every(x=>x.delta===null),true);assert.equal(compare(data,f,"GUARD","SESS-COUNT").every(x=>x.compatible),true);assert.equal(compare(data,f,"GUARD","GUARD").every(x=>!x.compatible),true)});
test("reject unsafe or unsupported config",()=>{for(const x of [{chart:"c26"},{color:"url(https://example.test)"},{fontSize:100},{bogus:true},{legend:"false"}])assert.throws(()=>validateSettings(x,catalog))});
test("inheritance and override isolated",()=>{const shared={fontSize:16,color:"#112233"},a=effectiveSettings([shared,{chart:"c5"}],catalog),b=effectiveSettings([shared,{color:"#123456"}],catalog);assert.equal(a.color,"#112233");assert.equal(b.color,"#123456");assert.equal(a.fontSize,b.fontSize);assert.equal(shared.color,"#112233")});
test("version conflict and append rollback",()=>{const h=[{version:1,settings:defaultSettings}],n=publish(h,{chart:"c5"},1,catalog);assert.throws(()=>publish(n,{chart:"c1"},1,catalog));const r=rollback(n,1,2,catalog);assert.equal(r.at(-1).settings.chart,"c1");assert.equal(r.at(-1).version,3);assert.equal(h.length,1);assert.deepEqual(decodeHistory(JSON.stringify(r),catalog),r)});
test("pagination with unknown last",()=>{const p=paginate(filterRows(data,f),3,5,"value");assert.equal(p.index,1);assert.equal(p.items[0].value,null)});
test("live data and erroneous day rejected",()=>{assert.throws(()=>parseFixtures({...data,data_mode:"observed"}));const bad=structuredClone(data);bad.metrics.at(-1).day_status="closed";assert.throws(()=>parseFixtures(bad))});
import {exportFixtureCsv} from "../web/model.mjs";
test("CSV scoped fixture row count, zero, unknown, maturity and provenance",()=>{
  const csv=exportFixtureCsv(data,f,2),lines=csv.trim().split("\r\n");
  assert.equal(lines.length,7);assert.match(csv,/"fixture","2"/);assert.match(csv,/"0","process"/);
  assert.match(csv,/""\s*,"process"/);assert.match(exportSourceCsv(sourceFixture,reportData,"processes",{...rf,product:"Inventor",from:"2026-12-26"},{},defaultSourceProfile("processes")),/"provisional"/);assert.match(csv,/"SRC-POLL","POLL"/);
  assert.doesNotMatch(csv,/SRC-GUARD/);
});
test("CSV reject live and formula injection",()=>{
  const x=structuredClone(data);x.metrics[0].dimensions.product_id="=1+1";
  const csv=exportFixtureCsv(x,{...f,product:"=1+1"},1);
  assert.match(csv,/"'=1\+1"/);assert.throws(()=>exportFixtureCsv({...x,data_mode:"observed"},f,1));
});
test("lollipop and independent dot use actual series bindings",()=>{
  for(const id of ["c65","c107"]){const r=catalog.find(x=>x.id===id);assert.equal(r.dataset_shape,"series");assert.deepEqual(r.required_fields,["period","value"]);assert.equal(validateSettings({chart:id},catalog).chart,id)}
  assert.equal(catalog.find(x=>x.id==="c65").renderer,"lollipop");assert.equal(catalog.find(x=>x.id==="c107").renderer,"dot");
});

test("histogram preserves zero, right edge and missing",()=>{assert.deepEqual(histogram([0,1,2,null],2),{bins:[{lower:0,upper:1,count:1},{lower:1,upper:2,count:2}],missing:1});assert.deepEqual(histogram([0,0,null],8),{bins:[{lower:0,upper:0,count:2}],missing:1});assert.deepEqual(histogram([null],8),{bins:[],missing:1});assert.throws(()=>histogram([NaN],8));assert.throws(()=>validateSettings({bins:33},catalog));assert.equal(validateSettings({chart:"c49",bins:5},catalog).bins,5)});

test("ECDF ties, zero, missing and terminal fraction",()=>{assert.deepEqual(ecdf([2,0,2,null]),{points:[{x:0,fraction:1/3},{x:2,fraction:1}],known:3,missing:1});assert.deepEqual(ecdf([null]),{points:[],known:0,missing:1});assert.throws(()=>ecdf([Infinity]));assert.equal(validateSettings({chart:"c95"},catalog).chart,"c95")});
test("Tukey box uses explicit quantile and observed whiskers",()=>{const r=boxSummary([0,1,2,3,100,null]);assert.deepEqual(r,{known:5,missing:1,summary:{q1:1,median:2,q3:3,lower:0,upper:3,outliers:[100],min:0,max:100}});assert.equal(boxSummary([null]).summary,null);assert.equal(boxSummary([5]).summary.median,5);assert.equal(validateSettings({chart:"c27"},catalog).chart,"c27")});

test("comparison rejects unequal coverage or grain",()=>{const changed=structuredClone(data);for(const r of changed.metrics)if(r.source.channel_id==="SESS-COUNT")r.coverage=.5;assert.equal(compare(changed,f,"GUARD","SESS-COUNT").every(x=>x.delta===null),true);for(const r of changed.metrics)if(r.source.channel_id==="SESS-COUNT"){r.coverage=1;r.grain="day"}assert.equal(compare(changed,f,"GUARD","SESS-COUNT").every(x=>!x.compatible),true)});

import {advancedTypes,prepareAdvanced,drawAdvanced} from "../web/advanced-charts.mjs";
import {exportConfig,importConfig,assertCompatibleChartRows} from "../web/model.mjs";
const sampleRows=values=>values.map((value,i)=>({period:{from:new Date(Date.UTC(2026,11,21+i,8)).toISOString()},value,day_status:i===values.length-1?"provisional":"closed"}));
const advancedIds=["c2","c12","c13","c24","c39","c55","c86","c116","c10","c11","c15","c21","c40","c51","c52","c68","c73","c91","c97","c108","c111"];
// Canvas call-level smoke, not a real browser or visual acceptance.
function fakeCanvas(){
  const calls=[];
  return {calls,ctx:new Proxy({},{
    get(target,prop){if(prop in target)return target[prop];return (...args)=>{
      assert.ok(args.filter(x=>typeof x==="number").every(Number.isFinite),String(prop));calls.push([prop,...args]);
    }},
    set(target,prop,value){target[prop]=value;return true;}
  })};
}
for(const id of advancedIds)test("advanced fixture preset "+id+" model and canvas calls",()=>{
  const entry=catalog.find(r=>r.id===id);
  assert.equal(entry.status,"fixture-renderer");assert.ok(Object.hasOwn(advancedTypes,entry.renderer));
  assert.equal(validateSettings({chart:id},catalog).chart,id);
  const model=prepareAdvanced(entry.renderer,sampleRows([0,3,3,7]));
  const {ctx,calls}=fakeCanvas(),text=drawAdvanced(ctx,640,300,entry.renderer,model,defaultSettings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:k=>k});
  assert.ok(calls.length>=(id==="c116"?5:8));assert.match(text,/provisional: 1/);assert.equal(model.known,4);
  assert.equal(prepareAdvanced(entry.renderer,sampleRows([null])).empty,true);
});
test("frequency presets count samples not summed observations",()=>{
  for(const renderer of ["pie","doughnut","pareto","polar-area","polar-bar","radial-bar","treemap","pictorial"]){
    const m=prepareAdvanced(renderer,sampleRows([0,0,10,null]));assert.equal(m.known,3);assert.equal(m.missing,1);
    assert.deepEqual(m.frequencies.map(r=>[r.value,r.count]),[[0,2],[10,1]]);assert.equal(m.frequencies.at(-1).cumulative,1);
  }
});
test("waterfall is signed change and never bridges missing observations",()=>{
  const m=prepareAdvanced("waterfall",sampleRows([5,2,8]));
  assert.deepEqual(m.steps.map(r=>[r.from,r.to]),[[0,5],[5,2],[2,8]]);
  assert.throws(()=>prepareAdvanced("waterfall",sampleRows([5,null,8])));
});
test("endpoints reject unknown endpoint and display actual zero",()=>{
  for(const renderer of ["slope","dumbbell"]){
    assert.equal(prepareAdvanced(renderer,sampleRows([0,null,3])).delta,3);
    assert.throws(()=>prepareAdvanced(renderer,sampleRows([null,3])));
  }
});
test("calendar never fabricates daily aggregation or absent samples",()=>{
  const rows=sampleRows([0,null,3]);rows[2].period.from="2026-12-25T08:00:00Z";
  const m=prepareAdvanced("calendar",rows);
  assert.equal(m.cells.find(c=>c.day==="2026-12-21").value,0);
  assert.equal(m.cells.find(c=>c.day==="2026-12-22").present,true);
  assert.equal(m.cells.find(c=>c.day==="2026-12-23").present,false);
  rows[1].period.from="2026-12-21T09:00:00Z";assert.throws(()=>prepareAdvanced("calendar",rows));
});
test("jitter only separates repeated samples on categorical axis",()=>{
  const m=prepareAdvanced("jitter",sampleRows([4,4,4,0,null]));
  assert.deepEqual(m.points.map(p=>p.value),[4,4,4,0]);assert.deepEqual(m.points.map(p=>p.offset),[0,1,-1,0]);assert.equal(m.missing,1);
});
test("timestamp scatter and timeline preserve unequal real UTC intervals",()=>{
  const r=sampleRows([1,null,3]);r[2].period.from="2026-12-26T08:00:00Z";
  const m=prepareAdvanced("scatter-time",r);assert.equal(m.points[2].t-m.points[0].t,5*86400000);
  assert.equal(m.points[1].value,null);assert.equal(prepareAdvanced("timeline",r).points.length,3);
  r[1].period.from=r[0].period.from;assert.throws(()=>prepareAdvanced("timeline",r));
});
test("portable configuration round-trip is preview-only local version append",()=>{
  const original=[{version:1,settings:defaultSettings}],exported=exportConfig({...defaultSettings,chart:"c111",fontSize:17},97,catalog);
  const imported=importConfig(exported,catalog);assert.equal(imported.sourceVersion,97);assert.equal(original.at(-1).settings.chart,"c1");
  const published=publish(original,imported.settings,1,catalog);assert.equal(published.at(-1).version,2);assert.equal(published.at(-1).settings.chart,"c111");
  assert.equal(rollback(published,1,2,catalog).at(-1).settings.chart,"c1");
});
test("configuration import rejects unknown fields, versions, unsupported types, size and polluted scopes",()=>{
  const envelope=JSON.parse(exportConfig(defaultSettings,1,catalog));
  for(const bad of [{...envelope,schemaVersion:2},{...envelope,extra:1},{...envelope,settings:{chart:"c26"}},{...envelope,settings:{fontSize:100}},{...envelope,sourceVersion:0}]){
    assert.throws(()=>importConfig(JSON.stringify(bad),catalog));
  }
  assert.throws(()=>importConfig(" ".repeat(16385),catalog));
  assert.throws(()=>effectiveSettings([JSON.parse('{"__proto__":{"chart":"c26"}}')],catalog));
});
test("fixture boundary validates provenance, day, source, UTC and coverage",()=>{
  for(const patch of [
    {authorization_context:"observed"},{coverage:1.1},{computed_at:"2026-02-30T00:00:00Z"},
    {comparison_compatible:"true"},{day_status:"made_up"},{source:{...data.metrics[0].source,revision:-1}},
    {period:{from:"2026-12-21T08:00:00+00:00",to:"2026-12-21T08:05:00Z"}}
  ]){const bad=structuredClone(data);Object.assign(bad.metrics[0],patch);assert.throws(()=>parseFixtures(bad))}
  assert.throws(()=>filterRows(data,{...f,channel:"constructor"}));
  assert.throws(()=>filterRows(data,{...f,from:"2026-02-30"}));
});

test("chart scope guard rejects mixed series but permits product matrix",()=>{const rows=filterRows(data,f);assert.equal(assertCompatibleChartRows(rows),rows);const mixed=structuredClone(rows);mixed[1].dimensions.user_id="another";assert.throws(()=>assertCompatibleChartRows(mixed));const all=filterRows(data,{...f,product:""});assert.throws(()=>assertCompatibleChartRows(all));assert.equal(assertCompatibleChartRows(all,{matrix:true}),all);mixed[1].dimensions.user_id=mixed[0].dimensions.user_id;mixed[1].source.rule_version="different";assert.throws(()=>assertCompatibleChartRows(mixed))});

test("conflicting or unknown quality cannot produce numeric comparison delta",()=>{const changed=structuredClone(data);for(const r of changed.metrics)if(r.source.channel_id==="SESS-COUNT")r.quality="conflict";assert.ok(compare(changed,f,"GUARD","SESS-COUNT").every(x=>!x.compatible&&x.delta===null));});

test("polar area and bar encode count using distinct radius semantics",()=>{
  const model=prepareAdvanced("polar-area",sampleRows([0,0,0,0,1]));
  for(const [renderer,ratio] of [["polar-area",.5],["polar-bar",.25]]){
    const {ctx,calls}=fakeCanvas();drawAdvanced(ctx,640,300,renderer,model,defaultSettings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:x=>x});
    const arcs=calls.filter(c=>c[0]==="arc");assert.equal(arcs.length,2);assert.ok(Math.abs(arcs[1][3]/arcs[0][3]-ratio)<1e-12);
  }
});
test("flat treemap allocates rectangle area by sample count",()=>{
  const {ctx,calls}=fakeCanvas(),model=prepareAdvanced("treemap",sampleRows([0,0,0,1]));
  drawAdvanced(ctx,640,300,"treemap",model,defaultSettings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:x=>x});
  const rects=calls.filter(c=>c[0]==="fillRect");assert.equal(rects.length,2);assert.equal(rects[0][3]/rects[1][3],3);
});
test("pictorial has exactly one mark per known observation",()=>{
  const {ctx,calls}=fakeCanvas(),model=prepareAdvanced("pictorial",sampleRows([0,0,7,null]));
  drawAdvanced(ctx,640,300,"pictorial",model,defaultSettings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:x=>x});
  assert.equal(calls.filter(c=>c[0]==="arc").length,3);assert.throws(()=>prepareAdvanced("pictorial",sampleRows(Array(101).fill(1))));
  assert.throws(()=>prepareAdvanced("radial-bar",sampleRows(Array.from({length:13},(_,i)=>i))));
});
test("stem-and-leaf reconstructs integer samples, keeps zero and rejects lossy decimal",()=>{
  const m=prepareAdvanced("stem-leaf",sampleRows([13,0,17,13,null]));
  assert.deepEqual(m.stems,[{stem:0,leaves:[0]},{stem:1,leaves:[3,3,7]}]);assert.equal(m.missing,1);
  assert.throws(()=>prepareAdvanced("stem-leaf",sampleRows([1.25])));
  assert.throws(()=>prepareAdvanced("stem-leaf",sampleRows(Array(21).fill(1))));
});

import {decodeBookmarks,encodeBookmarks,saveBookmark,restoreBookmark} from "../web/model.mjs";
for(const id of ["c50","c78","c99","c102","c103","c119"])test("statistical preset "+id+" model and Canvas calls",()=>{
  const entry=catalog.find(r=>r.id===id),settings=validateSettings({chart:id,cusumTarget:3},catalog);
  assert.equal(entry.status,"fixture-renderer");
  const model=prepareAdvanced(entry.renderer,sampleRows([0,3,3,7]),settings);
  const {ctx,calls}=fakeCanvas();
  const text=drawAdvanced(ctx,640,300,entry.renderer,model,settings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:k=>k});
  assert.ok(calls.length>=8);assert.match(text,/provisional: 1/);assert.equal(model.known,4);
});
test("QQ uses normal plotting positions and sorted known samples",()=>{
  const q=prepareAdvanced("qq-normal",sampleRows([7,0,null,3]));
  assert.deepEqual(q.points.map(p=>p.y),[0,3,7]);assert.equal(q.missing,1);
  assert.ok(Math.abs(q.points[0].x+0.9674216)<1e-5);assert.ok(Math.abs(q.points[1].x)<1e-5);
  assert.ok(Math.abs(q.points[2].x-0.9674216)<1e-5);
  assert.throws(()=>prepareAdvanced("qq-normal",sampleRows([1,null,2])));
});
test("retrospective individuals chart moving-range limits and gaps",()=>{
  const m=prepareAdvanced("control-imr",sampleRows([1,2,3,4]));
  assert.equal(m.center,2.5);assert.ok(Math.abs(m.upper-(2.5+3/1.128))<1e-12);
  assert.ok(Math.abs(m.lower-(2.5-3/1.128))<1e-12);
  assert.throws(()=>prepareAdvanced("control-imr",sampleRows([1,null,2,3])));
  const r=sampleRows([1,2,3]);r[2].period.from="2027-01-01T08:00:00Z";
  assert.throws(()=>prepareAdvanced("control-imr",r));
});
test("signed CUSUM requires explicit target, no gap interpolation",()=>{
  const settings=validateSettings({chart:"c119",cusumTarget:2},catalog);
  const m=prepareAdvanced("cusum",sampleRows([0,4,1,2]),settings);
  assert.deepEqual(m.points.map(p=>p.value),[-2,0,-1,-1]);assert.throws(()=>validateSettings({chart:"c119"},catalog));
  assert.throws(()=>prepareAdvanced("cusum",sampleRows([0,null,2]),settings));
  assert.throws(()=>prepareAdvanced("cusum",sampleRows([0,1,2]),{}));
});
test("Gaussian density explicit bandwidth and near-integral on bounded sample",()=>{
  const m=prepareAdvanced("density",sampleRows([0,1,2,null]),{densityBandwidth:1});
  assert.equal(m.missing,1);assert.equal(m.bandwidth,1);assert.equal(m.points[0].x,-3);
  const integral=m.points.slice(1).reduce((a,p,i)=>a+(p.x-m.points[i].x)*(p.y+m.points[i].y)/2,0);
  assert.ok(integral>.99&&integral<1.01);
  assert.throws(()=>prepareAdvanced("density",sampleRows([0,0,0])));
  assert.ok(prepareAdvanced("violin",sampleRows([0,0,0]),{densityBandwidth:1}).points.every(p=>Number.isFinite(p.y)));
  assert.throws(()=>validateSettings({densityBandwidth:0},catalog));
  assert.throws(()=>prepareAdvanced("density",sampleRows([1e12,1e12]),{densityBandwidth:1e-9}));
});
const bookmark={name:"fixture overview",filters:f,settings:{chart:"c5"},sourceVersion:1};
test("bookmark snapshot roundtrip without publication or mutable settings",()=>{
  const items=saveBookmark([],bookmark,data,catalog),raw=encodeBookmarks(items,data,catalog);
  const restored=restoreBookmark(decodeBookmarks(raw,data,catalog),bookmark.name,data,catalog);
  assert.deepEqual(restored.filters,f);assert.equal(restored.settings.chart,"c5");
  restored.settings.chart="c1";assert.equal(items[0].settings.chart,"c5");
  assert.throws(()=>saveBookmark(items,bookmark,data,catalog));
});
test("bookmark rejects stale or widened scope, unknown fields and tampered storage",()=>{
  for(const filters of [{...f,product:"missing"},{...f,user:"missing"},{...f,channel:"constructor"},{...f,from:"2027-01-01"},{...f,role:"admin"}])
    assert.throws(()=>saveBookmark([],{...bookmark,filters},data,catalog));
  assert.throws(()=>saveBookmark([],{...bookmark,settings:{chart:"c26"}},data,catalog));
  assert.throws(()=>saveBookmark([],{...bookmark,authorization_context:"admin"},data,catalog));
  assert.throws(()=>decodeBookmarks(" ".repeat(65537),data,catalog));
  assert.throws(()=>decodeBookmarks(JSON.stringify({format:"dashspec.fixture.bookmarks",schemaVersion:2,items:[]}),data,catalog));
  assert.throws(()=>restoreBookmark([],"missing",data,catalog));
});
test("reject empty fixture evidence refs",()=>{
  const bad=structuredClone(data);bad.metrics[0].source.source_record_refs=[];assert.throws(()=>parseFixtures(bad));
});

import {narrowFilters,drillObservation} from "../web/model.mjs";
import {layoutBeeswarm} from "../web/advanced-charts.mjs";
test("date zoom narrows rows without modifying base selection",()=>{
  const next=narrowFilters(data,f,{from:"2026-12-23",to:"2026-12-24"});
  assert.equal(filterRows(data,next).length,2);assert.equal(f.from,"2026-12-21");
  assert.equal(next.channel,f.channel);assert.equal(next.product,f.product);
});
test("drill visible observation narrows all dimensions, preserves unknown and zero",()=>{
  for(const row of filterRows(data,f).slice(2,4)){
    const next=drillObservation(data,f,row),rows=filterRows(data,next);
    assert.equal(rows.length,1);assert.equal(rows[0].value,row.value);
    assert.equal(next.user,row.dimensions.user_id);assert.equal(next.device,row.dimensions.device_id);
    assert.equal(next.from,next.to);assert.equal(next.channel,"POLL");
  }
});
test("cross-filter cannot widen date/scope, change source or select missing rows",()=>{
  for(const patch of [{from:"2026-12-20"},{to:"2026-12-27"},{product:""},{product:"fixture-CAD-B"},{channel:"GUARD"},{user:"missing"},{from:"2026-12-25",to:"2026-12-22"},{user:null}])
    assert.throws(()=>narrowFilters(data,f,patch));
  const other=filterRows(data,{...f,channel:"GUARD"})[0];assert.throws(()=>drillObservation(data,f,other));
  const row=structuredClone(filterRows(data,f)[0]);row.source.revision+=1;assert.throws(()=>drillObservation(data,f,row));
});
test("filter validation rejects non-string scope rather than treating it as All",()=>{
  for(const value of [null,false,0,[],{},undefined])assert.throws(()=>filterRows(data,{...f,user:value}));
});
test("mean counts known zero, excludes null, never divides empty sample",()=>{
  assert.equal(summary([{value:0},{value:6},{value:null}]).mean,3);
  assert.equal(summary([{value:null}]).mean,null);
  assert.ok(Number.isFinite(summary([{value:Number.MAX_VALUE},{value:Number.MAX_VALUE}]).mean));
});
test("pagination rejects invalid numeric bounds",()=>{
  for(const [p,s] of [[NaN,10],[1,0],[1,501],[1.2,5],[1,2.5]])assert.throws(()=>paginate([],p,s));
});
test("height and annotation validated and versioned without changing defaults",()=>{
  const h=[{version:1,settings:defaultSettings}],next=publish(h,{chartHeight:480,annotation:"Fixture note"},1,catalog);
  assert.equal(next.at(-1).settings.chartHeight,480);assert.equal(next.at(-1).settings.annotation,"Fixture note");
  assert.equal(rollback(next,1,2,catalog).at(-1).settings.chartHeight,300);
  for(const patch of [{chartHeight:239},{chartHeight:721},{chartHeight:301},{annotation:"a".repeat(241)},{annotation:"x\n"}])assert.throws(()=>validateSettings(patch,catalog));
});
test("beeswarm no overlaps, retains measured x, deterministic ties and rejects impossible viewport",()=>{
  const input=prepareAdvanced("beeswarm",sampleRows([0,0,0,1,2,null])).points;
  const pts=layoutBeeswarm(input,300,200);
  assert.deepEqual(pts,layoutBeeswarm(input,300,200));assert.equal(pts.length,5);
  for(let i=0;i<pts.length;i++){assert.equal(pts[i].x,150*pts[i].value);for(let j=0;j<i;j++)assert.ok(Math.hypot(pts[i].x-pts[j].x,pts[i].y-pts[j].y)>=7-1e-8)}
  assert.throws(()=>layoutBeeswarm(input,300,6));assert.throws(()=>prepareAdvanced("beeswarm",sampleRows(Array(151).fill(1))));
});
test("residual linear fit uses actual UTC spacing, retains null exclusion",()=>{
  const rows=sampleRows([1,3,null,7,9]),m=prepareAdvanced("residual-time",rows);
  assert.equal(m.missing,1);assert.ok(Math.abs(m.slope-2)<1e-12);assert.ok(m.points.every(p=>Math.abs(p.value)<1e-12));
  assert.deepEqual(m.points.map(p=>p.observed),[1,3,7,9]);
  assert.throws(()=>prepareAdvanced("residual-time",sampleRows([1,null,2])));
  const varied=prepareAdvanced("residual-time",sampleRows([0,4,1,6]));assert.ok(Math.abs(varied.points.reduce((a,p)=>a+p.value,0))<1e-12);
});
for(const id of ["c96","c109"])test("new "+id+" model and Canvas calls",()=>{
  const entry=catalog.find(r=>r.id===id),settings=validateSettings({chart:id},catalog);
  assert.equal(entry.status,"fixture-renderer");
  const m=prepareAdvanced(entry.renderer,sampleRows([0,3,3,7]),settings),{ctx,calls}=fakeCanvas();
  const result=drawAdvanced(ctx,640,300,entry.renderer,m,settings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:k=>k});
  assert.ok(calls.length>=8);assert.match(result,/provisional: 1/);assert.equal(m.known,4);
});

import {createReportFixture,buildReport,zoomRange,brushedRange} from "../web/report-model.mjs";
const reportData=createReportFixture(),rf={channel:"POLL",product:"",user:"",device:"",from:"2026-10-28",to:"2026-12-26"};
const scopedPollRows=filterRows(reportData,rf);
test("expanded deterministic fixtures have 365 days and independent four channels",()=>{
  assert.equal(reportData.metrics.length,316780);
  assert.equal(new Set(reportData.metrics.map(r=>r.source.source_record_refs[0])).size,316780);
  assert.equal(new Set(reportData.metrics.map(r=>r.period.from.slice(0,10))).size,365);
  assert.equal(reportData.metrics.filter(r=>r.day_status==="provisional").length,284);
  assert.equal(reportData.metrics.filter(r=>r.source.channel_id==="POLL").length,237940);
  assert.deepEqual(createReportFixture().metrics.slice(0,4),reportData.metrics.slice(0,4));
});
test("report groupings reconcile independent snapshots and dimensions",()=>{
  for(const [view,count] of [["overview",11],["programs",11],["users",31],["computers",54],["analytics",11]]){
    const r=buildReport(reportData,rf,view);
    assert.equal(r.rows,39301);assert.equal(r.groups.length,count);
    assert.equal(r.groups.reduce((n,g)=>n+g.count,0),r.rows);
    assert.equal(r.trend.reduce((n,g)=>n+g.count,0),r.rows);
    assert.equal(r.quality.knownClosed+r.quality.knownPrelim+r.quality.unknown,r.rows);
    assert.deepEqual(r.unique,{products:11,users:31,computers:54});
    assert.equal(r.matrix.length,Math.min(count,12));assert.equal(r.matrix[0].cells.length,60);
  }
});
test("reports preserve source units, filtered scope and unknown vs zero",()=>{
  for(const [channel,unit] of [["POLL","process"],["GUARD","session"],["SESS-COUNT","session"],["SESS-FLEX","license"]]){
    const r=buildReport(reportData,{...rf,channel,product:"Inventor",from:"2026-12-26"},"programs");
    assert.equal(r.unit,unit);assert.ok(r.rows>0);if(channel!=="POLL")assert.equal(r.rows,6);assert.equal(r.total.provisional,r.rows);assert.equal(r.groups.length,1);
    assert.equal(r.total.known+r.total.unknown,r.rows);
  }
  const empty=buildReport(reportData,{...rf,product:"nonexistent"},"overview");
  assert.equal(empty.total.mean,null);assert.equal(empty.rows,0);assert.ok(empty.trend.every(x=>x.mean===null));
});
test("report wheel zoom and mouse brush stay within base range",()=>{
  let range=[0,59];
  for(let i=0;i<25;i++)range=zoomRange(60,range,.7,1);
  assert.equal(range[0],range[1]);assert.ok(range[0]>=0&&range[1]<60);
  for(let i=0;i<25;i++)range=zoomRange(60,range,.7,-1);
  assert.deepEqual(range,[0,59]);assert.deepEqual(brushedRange([10,30],.25,.75),[15,25]);
  assert.deepEqual(brushedRange([10,30],.75,.25),[15,25]);
  assert.throws(()=>zoomRange(60,[0,59],2,1));assert.throws(()=>brushedRange([0,59],-.1,1));
});
test("expanded scope identity permits distinct users but rejects duplicate snapshot",()=>{
  const first=reportData.metrics[0],other=structuredClone(first);other.dimensions.user_id="DEMO-OTHER";
  assert.equal(parseFixtures({data_mode:"fixture",business_day:reportData.business_day,metrics:[first,other]}).metrics.length,2);
  assert.throws(()=>parseFixtures({data_mode:"fixture",business_day:reportData.business_day,metrics:[first,first]}));
});

import {defaultReportConfig,defaultReportPage,validateReportConfig,validateReportPage,decodeReportConfig,updateReportPage,moveReportWidget,dropReportWidget} from "../web/report-settings.mjs";
import {renderReport,resetReportZoom,reportConfigPanel} from "../web/report-ui.mjs";
test("report DOM and Canvas call smoke: multiple panels, zoom and cross-filter callbacks",()=>{
  // Local call-level mock, not browser/visual acceptance.
  class E{
    constructor(tag){this.tag=tag;this.children=[];this.style={setProperty(k,v){this[k]=v},removeProperty(k){const old=this[k]??"";delete this[k];return old}};this.dataset={};this.listeners={};this.clientWidth=640;this.classList={add:(name)=>{this.className=((this.className??"")+" "+name).trim()},toggle(){},remove(){},contains: name=>(this.className??"").split(" ").includes(name)}}
    append(...nodes){for(const n of nodes){this.children.push(n);n.parent=this;if(this.tag==="select"&&n.tag==="option"&&this.value===undefined)this.value=n.value??n.textContent??""}}
    prepend(...nodes){for(const n of nodes)n.parent=this;this.children.unshift(...nodes)}
    insertBefore(node,ref){const i=this.children.indexOf(ref);this.children.splice(i<0?this.children.length:i,0,node);node.parent=this}
    click(){this.onclick?.()} focus(){}
    replaceChildren(...nodes){this.children=[];this.append(...nodes)}
    replaceWith(n){const i=this.parent.children.indexOf(this);this.parent.children[i]=n;n.parent=this.parent}
    setAttribute(k,v){(this.attrs??={})[k]=v} addEventListener(k,cb){this.listeners[k]=cb} setPointerCapture(){}
    get isConnected(){return this.tag==="main"||Boolean(this.parent?.children.includes(this)&&this.parent.isConnected)}
    get clientHeight(){return Number.parseInt(this.style.height)||300}
    getBoundingClientRect(){return {left:0}}
    querySelector(){return null} querySelectorAll(){return []} closest(){return null} get options(){return this.children} get firstChild(){return this.children[0]}
    getContext(){this.canvasMock=fakeCanvas();return this.canvasMock.ctx}
  }
  const previous={document:globalThis.document,window:globalThis.window,getComputedStyle:globalThis.getComputedStyle};
  globalThis.document={createElement:t=>new E(t),documentElement:new E("html")};globalThis.window={devicePixelRatio:1};
  globalThis.getComputedStyle=()=>({getPropertyValue:()=>"#aaaaaa"});
  const walk=(root,cls)=>[...(root.className?.split(" ").includes(cls)?[root]:[]),...root.children.flatMap(c=>walk(c,cls))];
  try{
    resetReportZoom();const root=new E("main");let selected=null;
    renderReport(root,reportData,rf,"overview","ru",x=>selected=x,defaultSettings);
    assert.equal(walk(root,"report-panel").length,7);assert.equal(walk(root,"heat-cell").length,660);
    const first=walk(root,"report-range")[0].textContent;
    walk(root,"report-canvas")[0].listeners.wheel({clientX:300,deltaY:-100,preventDefault(){}});
    assert.equal(walk(root,"report-range")[0].textContent,first);
    walk(root,"report-canvas")[0].listeners.wheel({clientX:300,deltaY:-100,ctrlKey:true,preventDefault(){}});
    assert.notEqual(walk(root,"report-range")[0].textContent,first);
    walk(root,"rank-row")[0].onclick();assert.ok(selected.product);
    resetReportZoom();renderReport(root,reportData,rf,"users","ru",x=>selected=x,defaultSettings);
    assert.ok(walk(root,"cross-cell").length>0);
    const crossCell=walk(root,"cross-cell").find(b=>!b.disabled);crossCell.onclick();
    assert.ok(selected.user&&selected.product);
    let central=null;
    const centralPanel=reportConfigPanel("computers","ru",defaultReportPage("computers"),next=>central=next,null,true);
    assert.equal(centralPanel.open,true);
    const trendCard=walk(centralPanel,"report-config-card").find(c=>c.children[0].textContent==="Динамика среднего");
    const select=trendCard.children.flatMap(c=>c.children).find(c=>c.tag==="select");select.value="area";select.onchange();
    assert.equal(central.widgets.trend.type,"area");
    resetReportZoom();renderReport(root,reportData,rf,"analytics","en",()=>{},defaultSettings);
    assert.equal(walk(root,"report-panel").length,8);
    const p=defaultReportPage("overview");p.widgets.trend.type="area";p.widgets.quality.type="pie";
    p.widgets.ranking.type="dot";p.widgets.distribution.type="dot";p.widgets.heat.visible=false;
    p.widgets.trend.height=400;p.widgets.trend.xLabel="My X";p.widgets.trend.color="#ff0000";
    p.widgets.trend.annotation="Fixture comment";p.widgets.trend.wide=true;
    p.order=["quality","trend","ranking","heat","distribution","table","gantt"];
    let edited=null;renderReport(root,reportData,rf,"overview","en",()=>{},defaultSettings,p,config=>edited=config);
    const panels=walk(root,"report-panel"),ids=panels.map(n=>n.attrs["data-widget"]);
    assert.deepEqual(ids,["quality","trend","ranking","distribution","table","gantt"]);
    assert.equal(walk(root,"heat-cell").length,0);
    const trend=walk(panels[1],"report-canvas")[0];
    assert.equal(trend.style.height,"400px");assert.ok(trend.canvasMock.calls.some(c=>c[0]==="closePath"));
    assert.ok(trend.canvasMock.calls.some(c=>c[0]==="fillText"&&c[1]==="My X"));
    assert.equal(walk(root,"rank-dot").length,10);
    assert.ok(walk(panels[0],"report-canvas")[0].canvasMock.calls.some(c=>c[0]==="lineTo"));
    assert.ok(walk(panels[3],"report-canvas")[0].canvasMock.calls.some(c=>c[0]==="arc"));
    const cards=walk(root,"report-config-card");assert.equal(cards.length,9);
    const controls=cards[1].children.flatMap(c=>c.children).filter(c=>c.tag==="select");
    assert.equal(controls[0].value,"area");controls[0].value="column";controls[0].onchange();
    assert.equal(edited.widgets.trend.type,"column");assert.equal(p.widgets.trend.type,"area");
    const handle=walk(cards[0],"report-drag-handle")[0];handle.listeners.dragstart({dataTransfer:{setData(){}}});
    cards[2].listeners.drop({preventDefault(){}});assert.equal(edited.order[2],"quality");
    // A subsequent choice is made on the current (re-rendered) settings in the real UI.
    controls[0].onchange();
    renderReport(root,reportData,rf,"overview","en",()=>{},defaultSettings,edited);
    assert.ok(walk(walk(root,"report-panel")[1],"report-canvas")[0].canvasMock.calls.some(c=>c[0]==="fillRect"));
    resetReportZoom();const mp=defaultReportPage("overview");mp.widgets.trend.type="multi-line";let action="";
    const session={draft:true,version:2,versions:[1,2],publish:()=>action="publish",discard:()=>action="discard",restore:v=>action="restore "+v,export:()=>action="export",import:()=>{}};
    renderReport(root,reportData,rf,"overview","en",x=>selected=x,defaultSettings,mp,()=>{},session);
    assert.equal(walk(root,"report-series").length,4);assert.equal(walk(root,"report-draft").length,1);
    const names=walk(root,"report-series").map(x=>x.textContent);
    walk(root,"report-canvas")[0].listeners.wheel({clientX:300,deltaY:-100,ctrlKey:true,preventDefault(){}});
    assert.deepEqual(walk(root,"report-series").map(x=>x.textContent),names);
    walk(root,"report-series")[0].onclick();assert.equal(selected.product,names[0]);assert.ok(selected.from!==rf.from||selected.to!==rf.to);
    const all=n=>[n,...n.children.flatMap(all)];
    all(root).find(n=>n.textContent==="Publish changes").onclick();assert.equal(action,"publish");
    assert.equal(all(root).find(n=>n.textContent==="Export profile").disabled,true);
    all(root).find(n=>n.textContent==="Preview revision").onclick();assert.equal(action,"restore 2");
    let layout=null;
    mp.widgets.trend.metric="positive-share";renderReport(root,reportData,rf,"overview","en",()=>{},defaultSettings,mp,next=>layout=next,session);
    walk(root,"report-layout-toggle")[0].onclick();
    let direct=walk(root,"report-direct-drag");assert.equal(direct.length,7);
    direct[0].listeners.dragstart({dataTransfer:{setData(){}}});walk(root,"report-panel")[1].listeners.drop({preventDefault(){}});
    assert.equal(layout.order[1],"trend");
    const resize=walk(root,"report-resize-handle")[0];
    resize.listeners.pointerdown({button:0,pointerId:7,clientY:100,preventDefault(){}});
    resize.listeners.pointermove({pointerId:7,clientY:165});assert.match(resize.textContent,/340 px/);
    resize.listeners.pointerup({pointerId:7,clientY:165});assert.equal(layout.widgets.trend.height,340);
    resize.listeners.keydown({key:"ArrowDown",preventDefault(){}});assert.equal(layout.widgets.trend.height,300);
    const beforeCancel=layout;resize.listeners.pointerdown({button:0,pointerId:8,clientY:100,preventDefault(){}});
    resize.listeners.pointercancel({pointerId:8});resize.listeners.pointerup({pointerId:8,clientY:500});assert.equal(layout,beforeCancel);
    assert.ok(walk(root,"report-canvas")[0].canvasMock.calls.some(c=>c[0]==="fillText"&&c[1]==="%"));
    walk(root,"report-layout-toggle")[0].onclick();assert.equal(walk(root,"report-direct-drag").length,0);

  }finally{Object.assign(globalThis,previous);resetReportZoom()}
});


test("report configuration roundtrip is page-local and immutable",()=>{
  const base=defaultReportConfig(),p=defaultReportPage("programs");p.widgets.trend.type="column";p.widgets.trend.xLabel="Test";p.widgets.heat.visible=false;
  const next=updateReportPage(base,"programs",p);p.widgets.trend.color="#FFFFFF";
  assert.equal(base.pages.programs.widgets.trend.type,"multi-line");
  assert.equal(next.pages.overview.widgets.trend.type,"line");
  assert.equal(next.pages.programs.widgets.trend.color,"#39b7bd");
  assert.deepEqual(decodeReportConfig(JSON.stringify(next)),next);
});
test("report configuration rejects invalid type, shape, color, bounds and hidden quality",()=>{
  for(const [id,patch] of [["trend",{type:"pie"}],["quality",{visible:false}],["trend",{visible:false}],["trend",{fontSize:9}],["trend",{height:161}],["trend",{color:"red"}],["trend",{xLabel:"x\n"}],["heat",{unknown:1}]]){
    const p=defaultReportPage("overview");Object.assign(p.widgets[id],patch);
    assert.throws(()=>validateReportPage(p,"overview"));
  }
  const a=defaultReportPage("analytics");a.widgets.sourceQuality.visible=false;assert.throws(()=>validateReportPage(a,"analytics"));
  for(const bad of ["null","{}",JSON.stringify({...defaultReportConfig(),schema:2})," ".repeat(65537)])assert.throws(()=>decodeReportConfig(bad));
  const config=defaultReportConfig();config.pages.overview.order[0]="quality";assert.throws(()=>validateReportConfig(config));
});
test("report reorder preserves all widgets and supports boundaries",()=>{
  const p=defaultReportPage("analytics"),q=moveReportWidget(p,"analytics","quality",-1);
  assert.deepEqual(q.order,p.order);assert.equal(p.order[0],"quality");
  assert.deepEqual(moveReportWidget(p,"analytics","quality",-1),p);
  assert.throws(()=>moveReportWidget(p,"analytics","missing",1));
  assert.throws(()=>moveReportWidget(p,"analytics","trend",2));
  const moved=dropReportWidget(p,"analytics","trend","table");assert.equal(moved.order.at(-2),"trend");
  assert.equal(p.order[0],"quality");assert.throws(()=>dropReportWidget(p,"analytics","trend","missing"));
});
test("report rejects mixed definitions, grains, mapping, rules, period durations and source IDs",()=>{
  const rows=filterRows(reportData,rf).slice(0,2);
  for(const change of [r=>r.definition_version="fixture-v2",r=>r.grain="day",r=>r.source.mapping_version="fixture-v2",r=>r.source.rule_version="fixture-v2",r=>r.period.to=new Date(Date.parse(r.period.from)+600000).toISOString(),r=>r.source.source_id="SRC-GUARD"]){
    const altered=structuredClone(rows);change(altered[1]);
    assert.throws(()=>buildReport({...reportData,metrics:altered},rf,"overview"));
  }
});
test("report rejects invalid maturity and numeric evidence with unknown quality or zero coverage",()=>{
  const row=filterRows(reportData,rf).find(r=>r.value!==null);
  for(const patch of [{day_status:"awaiting_close"},{quality:"conflict"},{coverage:0},{coverage:null},{value:NaN}]){
    assert.throws(()=>buildReport({...reportData,metrics:[{...row,...patch}]},rf,"overview"));
  }
});
test("comparison preserves both evidence rows but no delta across incompatible versions",()=>{
  for(const field of ["mapping_version","rule_version"]){
    const changed=structuredClone(data);for(const r of changed.metrics)if(r.source.channel_id==="SESS-COUNT")r.source[field]="fixture-v2";
    const pairs=compare(changed,f,"GUARD","SESS-COUNT");
    assert.ok(pairs.length&&pairs.every(x=>x.left&&x.right&&!x.compatible&&x.delta===null));
  }
});

import {initialReportHistory,decodeReportHistory,encodeReportHistory,reportPublished,previewReportRevision,publishReportHistory,exportReportProfile,importReportProfile,reportHistoryLimit} from "../web/report-settings.mjs";
test("legacy report layout migrates without losing per-page settings",()=>{
  const p=defaultReportPage("programs");p.widgets.trend.height=480;
  const legacy=updateReportPage(defaultReportConfig(),"programs",p);
  const h=decodeReportHistory(JSON.stringify(legacy));
  assert.deepEqual(reportPublished(h),{version:1,config:legacy});
  assert.deepEqual(decodeReportHistory(encodeReportHistory(h)),h);
});
test("report preview and rollback append revisions without overwriting published state",()=>{
  const h=initialReportHistory(),p=defaultReportPage("overview");p.widgets.trend.type="column";
  const draft=updateReportPage(reportPublished(h).config,"overview",p);
  assert.equal(reportPublished(h).config.pages.overview.widgets.trend.type,"line");
  const next=publishReportHistory(h,draft,1);assert.equal(reportPublished(next).version,2);
  assert.equal(reportPublished(next).config.pages.overview.widgets.trend.type,"column");
  const restored=publishReportHistory(next,previewReportRevision(next,1),2);assert.equal(reportPublished(restored).version,3);
  assert.deepEqual(reportPublished(restored).config,reportPublished(h).config);
  assert.equal(next.revisions.length,2);assert.throws(()=>publishReportHistory(next,draft,1));
  assert.deepEqual(publishReportHistory(next,draft,2),next);
});
test("report history rejects invalid sequences, protected widget and size",()=>{
  const h=initialReportHistory();
  for(const x of [{...h,schema:9},{...h,revisions:[]},{...h,revisions:[{...h.revisions[0],version:2}]},{...h,revisions:[...h.revisions,...h.revisions]}])assert.throws(()=>decodeReportHistory(JSON.stringify(x)));
  const bad=structuredClone(h);bad.revisions[0].config.pages.overview.widgets.quality.visible=false;
  assert.throws(()=>encodeReportHistory(bad));
  assert.throws(()=>decodeReportHistory(" ".repeat(1024*1024+1)));
  assert.throws(()=>previewReportRevision(h,99));
  const full={schema:2,revisions:Array.from({length:reportHistoryLimit},(_,i)=>({version:i+1,config:defaultReportConfig()}))},draft=defaultReportConfig();draft.pages.overview.widgets.trend.height=400;
  assert.throws(()=>publishReportHistory(full,draft,reportHistoryLimit));
});
test("report profile export/import is presentation only and preview until published",()=>{
  const h=initialReportHistory(),raw=exportReportProfile(h),profile=importReportProfile(raw);
  assert.deepEqual(profile,reportPublished(h).config);
  const imported=JSON.parse(raw);imported.sourceVersion=100;imported.config.pages.users.widgets.trend.height=500;
  const draft=importReportProfile(JSON.stringify(imported));assert.equal(reportPublished(h).config.pages.users.widgets.trend.height,280);
  assert.equal(reportPublished(publishReportHistory(h,draft,1)).version,2);
  for(const bad of [{...imported,kind:"production"},{...imported,sourceVersion:0},{...imported,data:[]},{...imported,config:{schema:1,pages:{}}}])assert.throws(()=>importReportProfile(JSON.stringify(bad)));
  assert.throws(()=>importReportProfile(" ".repeat(65537)));
});
import {prepareMulti,drawMulti} from "../web/multi-charts.mjs";
const multiRows=filterRows(data,{...f,product:""});
for(const [id,type] of [["c7","grouped-bar"],["c54","product-range"],["c90","product-combo"]])test(id+" aligned fixture product series and Canvas calls",()=>{
  const c=catalog.find(r=>r.id===id);assert.equal(c.status,"fixture-renderer");assert.equal(c.renderer,type);assert.equal(validateSettings({chart:id},catalog).chart,id);
  const m=prepareMulti(type,multiRows),{ctx,calls}=fakeCanvas();
  assert.equal(m.series.length,3);assert.equal(m.times.length,6);assert.equal(m.known+m.unknown,multiRows.length);
  assert.equal(m.absent,0);assert.equal(m.provisional,3);
  const r=drawMulti(ctx,640,300,m,defaultSettings,{fg:"#fff",line:"#aaa",unit:"process",tr:k=>k});
  assert.ok(calls.length>20);assert.match(r.text,/fixture-CAD-A/);
  if(type==="product-range")assert.ok(m.ranges.some(r=>r.min===null));else assert.equal(r.legend.length,3);
});
test("aligned multi-series never fills missing values or treats range as complete",()=>{
  const m=prepareMulti("product-range",multiRows);
  for(let i=0;i<m.times.length;i++){
    const v=m.series.map(s=>s.points[i].value);
    if(v.some(n=>n===null))assert.equal(m.ranges[i].min,null);else assert.deepEqual([m.ranges[i].min,m.ranges[i].max],[Math.min(...v),Math.max(...v)]);
  }
  const reduced=prepareMulti("grouped-bar",multiRows.slice(1));assert.equal(reduced.absent,1);
  assert.ok(reduced.series.some(s=>s.points.some(p=>!p.present&&p.value===null)));
});
test("multi-series rejects duplicates, mixed scope, source, duration and definitions",()=>{
  for(const change of [r=>r.source.source_id="SRC-GUARD",r=>r.dimensions.device_id="foreign",r=>r.definition_version="v2",r=>r.period.to=new Date(Date.parse(r.period.to)+60000).toISOString(),r=>r.authorization_context="live"]){
    const rows=structuredClone(multiRows);change(rows[0]);assert.throws(()=>prepareMulti("grouped-bar",rows));
  }
  assert.throws(()=>prepareMulti("grouped-bar",[...multiRows,multiRows[0]]));
  assert.throws(()=>prepareMulti("product-combo",filterRows(data,f)));
});

import {reportTrendSeries} from "../web/report-model.mjs";
test("report top-four multi-series preserve original selection through zoom and exact sample means",()=>{
  const full=buildReport(reportData,rf,"users"),a=reportTrendSeries(full,[0,59]),b=reportTrendSeries(full,[40,59]);
  assert.equal(a.length,4);assert.deepEqual(a.map(s=>s.name),b.map(s=>s.name));
  for(let i=0;i<a.length;i++)assert.deepEqual(a[i].points.slice(40),b[i].points);
  assert.ok(a.every(s=>s.points.length===60));
  assert.throws(()=>reportTrendSeries(full,[0,60]));assert.throws(()=>reportTrendSeries(full,[0,1],9));
  const empty=buildReport(reportData,{...rf,product:"nonexistent"},"overview");assert.deepEqual(reportTrendSeries(empty,[0,59]),[]);
});

import {resizeReportWidget,moveVisibleReportWidget,toggleReportWidgetWidth} from "../web/report-settings.mjs";
import {reportMeasure,sampleQuantiles} from "../web/report-model.mjs";
import {layoutHexbins} from "../web/statistical-charts.mjs";
test("direct widget gestures are bounded, visible-only, immutable and preserve required quality",()=>{
  const p=defaultReportPage("overview");p.widgets.ranking.visible=false;
  const moved=moveVisibleReportWidget(p,"overview","trend",1);assert.ok(moved.order.indexOf("trend")>moved.order.indexOf("heat"));
  assert.equal(p.order[0],"trend");assert.equal(resizeReportWidget(p,"overview","trend",9999).widgets.trend.height,720);
  assert.equal(resizeReportWidget(p,"overview","trend",-9999).widgets.trend.height,160);
  assert.equal(resizeReportWidget(p,"overview","trend",11).widgets.trend.height,300);
  assert.equal(toggleReportWidgetWidth(p,"overview","trend").widgets.trend.wide,true);
  assert.equal(moved.widgets.quality.visible,true);assert.throws(()=>resizeReportWidget(p,"overview","ranking",20));
  assert.throws(()=>resizeReportWidget(p,"overview","trend",NaN));assert.throws(()=>toggleReportWidgetWidth(p,"overview","absent"));
});
test("legacy trend measure defaults to mean, unknown measures reject and key order is canonical",()=>{
  const p=defaultReportPage("overview"),old=structuredClone(p);delete old.widgets.trend.metric;
  assert.deepEqual(validateReportPage(old,"overview"),p);
  const reordered=structuredClone(p);reordered.widgets.trend=Object.fromEntries(Object.entries(p.widgets.trend).reverse());
  assert.equal(JSON.stringify(validateReportPage(reordered,"overview")),JSON.stringify(p));
  p.widgets.trend.metric="eval()";assert.throws(()=>validateReportPage(p,"overview"));
});
test("calculated ratios distinguish zero unknown absent and no denominator",()=>{
  const p={count:4,known:2,positive:1,mean:3};
  assert.equal(reportMeasure(p,"mean"),3);assert.equal(reportMeasure(p,"known-share"),50);assert.equal(reportMeasure(p,"positive-share"),50);
  const unknown={count:2,known:0,positive:0,mean:null};assert.equal(reportMeasure(unknown,"known-share"),0);assert.equal(reportMeasure(unknown,"positive-share"),null);
  assert.equal(reportMeasure({...unknown,count:0},"known-share"),null);
  assert.equal(reportMeasure({count:1,known:1,positive:0,mean:0},"positive-share"),0);
  assert.throws(()=>reportMeasure({...p,positive:3},"positive-share"));assert.throws(()=>reportMeasure(p,"user expression"));
  const r=buildReport(reportData,rf,"overview");assert.equal(r.total.positive,r.values.filter(v=>v>0).length);
  assert.equal(r.total.known,r.values.length);assert.ok(reportMeasure(r.total,"known-share")<=100);
});
test("nearest-rank quantiles are known samples only and not mutated",()=>{
  const a=[9,1,0,5];assert.deepEqual(sampleQuantiles(a),{p50:1,p95:9});assert.deepEqual(a,[9,1,0,5]);
  assert.deepEqual(sampleQuantiles([]),{p50:null,p95:null});assert.deepEqual(sampleQuantiles([0]),{p50:0,p95:0});assert.throws(()=>sampleQuantiles([null]));
});
test("report model rejects duplicate scope timestamp instead of counting twice",()=>{
  const r=filterRows(reportData,rf)[0];
  assert.throws(()=>buildReport({...reportData,metrics:[r,r]},rf,"overview"));
});
for(const [id,type] of [["c64","diverging-delta"],["c93","colored-scatter"],["c100","hexbin-time"]])test(id+" fixture statistical model and Canvas calls",()=>{
  const c=catalog.find(r=>r.id===id);assert.equal(c.status,"fixture-renderer");assert.equal(c.renderer,type);
  const settings=validateSettings({chart:id},catalog),model=prepareAdvanced(type,sampleRows([0,3,null,1,5]),settings),{ctx,calls}=fakeCanvas();
  assert.equal(model.known,4);assert.ok(drawAdvanced(ctx,640,300,type,model,settings,{fg:"#fff",line:"#aaa",unit:"process",tr:k=>k}).length>0);
  assert.ok(calls.length>=8);assert.equal(prepareAdvanced(type,sampleRows([null]),settings).empty,true);
});
test("signed change breaks on unknown and rejects unequal timestamp steps",()=>{
  const m=prepareAdvanced("diverging-delta",sampleRows([4,0,null,3,3,7]));
  assert.deepEqual(m.points.map(p=>p.value),[-4,null,null,0,4]);assert.equal(m.points.at(-1).provisional,true);
  const rows=sampleRows([0,2,5]);rows[2].period.from="2026-12-26T08:00:00Z";assert.throws(()=>prepareAdvanced("diverging-delta",rows));
});
test("hexbin layout conserves known sample counts and preliminary count, deterministic, bounded",()=>{
  const points=prepareAdvanced("hexbin-time",sampleRows([0,3,3,null,9,0])).points;
  const h=layoutHexbins(points,300,180,8);assert.deepEqual(layoutHexbins(points,300,180,8),h);
  assert.equal(h.cells.reduce((n,c)=>n+c.count,0),5);assert.equal(h.cells.reduce((n,c)=>n+c.provisional,0),1);
  assert.ok(h.cells.every(c=>c.x-h.radius>=-1e-8&&c.x+h.radius<=300+1e-8&&c.y-h.radius>=-1e-8&&c.y+h.radius<=180+1e-8));
  const same=layoutHexbins([{t:1,value:0},{t:1,value:0}],300,180,8);assert.equal(same.cells.length,1);assert.equal(same.cells[0].count,2);
  assert.throws(()=>layoutHexbins(points,300,180,0));assert.throws(()=>layoutHexbins(points,20,180,8));
});

import {reportPresentation} from "../web/report-model.mjs";
import {resolveCommand,commandList,localRecognizer,stopStream,openMicrophone,rmsLevel} from "../web/voice.mjs";
test("report purpose, dimensions and default layouts differ while scope reconciles",()=>{
  const views=["overview","programs","users","computers","analytics"];
  const profiles=views.map(v=>reportPresentation(buildReport(reportData,rf,v),"ru"));
  assert.equal(new Set(profiles.map(p=>p.table)).size,5);
  assert.equal(new Set(views.map(v=>JSON.stringify(defaultReportPage(v).order))).size,5);
  assert.ok(profiles.every(p=>p.kpis.length===7&&p.kpis.at(-2)[1]===39301));
  const users=buildReport(reportData,rf,"users"),g=users.groups[0];
  const rows=scopedPollRows.filter(r=>r.dimensions.user_id===g.name);
  assert.equal(g.products,new Set(rows.map(r=>r.dimensions.product_id)).size);
  assert.equal(g.computers,new Set(rows.map(r=>r.dimensions.device_id)).size);
  assert.equal(g.positiveDays,new Set(rows.filter(r=>r.value>0).map(r=>r.period.from.slice(0,10))).size);
  assert.equal(reportPresentation(buildReport(reportData,{...rf,product:"absent"},"users")).kpis[2][1],null);
});
test("safe voice allowlist handles both languages without partial or injected command",()=>{
  assert.equal(resolveCommand(" По пользователям! "),"users");assert.equal(resolveCommand("dark theme"),"dark");
  for(const q of ["удали лицензию","help; export","settings please","",null,"x".repeat(121)])assert.equal(resolveCommand(q),null);
  for(const lang of ["ru","en"])for(const c of commandList(lang))assert.equal(resolveCommand(c.phrase),c.id);
});
test("local recognizer fails closed for unsupported API and absent pack",async()=>{
  class Local {get processLocally(){return this.local}set processLocally(v){this.local=v}static async available(o){assert.deepEqual(o,{langs:["ru-RU"],processLocally:true});return "available"}}
  const r=await localRecognizer(Local,"ru");assert.equal(r.processLocally,true);assert.equal(r.lang,"ru-RU");
  await assert.rejects(localRecognizer(class {},"en"));
  Local.available=async()=>"downloadable";await assert.rejects(localRecognizer(Local,"ru"));
});
test("microphone test constrains audio and stops all tracks",async()=>{
  let stopped=0;const stream={getTracks:()=>[{stop:()=>stopped++},{stop:()=>stopped++}]};
  const media={getUserMedia:async opts=>{assert.deepEqual(opts,{audio:{deviceId:{exact:"local"}},video:false});return stream}};
  assert.equal(await openMicrophone(media,"local"),stream);stopStream(stream);assert.equal(stopped,2);
  assert.equal(rmsLevel(new Uint8Array([128,128])),0);assert.ok(rmsLevel(new Uint8Array([0,255]))>.9);
  await assert.rejects(openMicrophone(null,""));
});
test("cross-dimension evidence matrix counts positive snapshots without treating unknown as zero",()=>{
  for(const [view,primary,secondary] of [["programs","product_id","user_id"],["users","user_id","product_id"],["computers","device_id","product_id"]]){
    const m=buildReport(reportData,rf,view),cross=m.crossMatrix;assert.equal(cross.dimension,secondary);
    for(const r of cross.rows)for(let i=0;i<cross.columns.length;i++){
      const rows=scopedPollRows.filter(x=>x.dimensions[primary]===r.name&&x.dimensions[secondary]===cross.columns[i]);
      assert.equal(r.cells[i].count,rows.length);assert.equal(r.cells[i].known,rows.filter(x=>x.value!==null).length);assert.equal(r.cells[i].positive,rows.filter(x=>x.value>0).length);
    }
  }
  assert.equal(buildReport(reportData,rf,"analytics").crossMatrix,null)
});

import {estimatePollUsage} from "../web/poll-usage.mjs";
import {normalizeDateRange,matchesColumn,ctrlDropTarget} from "../web/ui-controls.mjs";
import {createAgentFixture} from "../web/report-model.mjs";
test("five-field agent fixture maps CPU-zero presence and PC/VDI parallel slots",()=>{
  const raw=createAgentFixture();assert.equal(raw.length,237940);
  assert.deepEqual(Object.keys(raw[0]).sort(),["computer_name","cpu_percent","executable_name","sample_time","user_name"]);
  assert.ok(raw.some(r=>r.cpu_percent===0));
  assert.ok(raw.some(r=>r.computer_name.includes("VDI")));
  const r=buildReport(reportData,rf,"overview");
  assert.equal(r.usage.deviceMinutes,scopedPollRows.length*5);
  assert.equal(r.usage.userMinutes,new Set(scopedPollRows.map(x=>JSON.stringify([x.dimensions.user_id,x.period.to]))).size*5);
  const slots=new Map();for(const x of scopedPollRows){const k=JSON.stringify(x.dimensions);if(!slots.has(k))slots.set(k,[]);slots.get(k).push(Date.parse(x.period.to))}
  const starts=[...slots.values()].reduce((n,ts)=>n+ts.sort((a,b)=>a-b).filter((t,i)=>i===0||t-ts[i-1]!==300000).length,0);assert.equal(r.usage.sessionCount,starts);
});
test("estimated usage merges adjacent endpoints, gap splits, simultaneous PC and VDI union",()=>{
  const row=(a,b,device="PC",value=1)=>({...structuredClone(reportData.metrics[0]),dimensions:{product_id:"CAD",user_id:"U",device_id:device},period:{from:"2026-12-25T08:"+a+":00Z",to:"2026-12-25T08:"+b+":00Z"},value});
  const rows=[row("20","25"),row("25","30"),row("35","40"),row("20","25","VDI"),row("25","30","VDI"),row("30","35","PC",null)];
  const e=estimatePollUsage(rows);assert.equal(e.deviceMinutes,25);assert.equal(e.userMinutes,15);assert.equal(e.sessionCount,3);
  assert.equal(e.sessions[0].start,"2026-12-25T08:20:00.000Z");assert.equal(e.sessions[0].minutes,10);
  assert.equal(estimatePollUsage([row("20","25","PC",null)]).deviceMinutes,null);
  assert.throws(()=>estimatePollUsage([rows[0],rows[0]]));assert.throws(()=>estimatePollUsage([row("20","26")]));
});
test("date range correction honors edited date in both directions and allows equality",()=>{
  assert.deepEqual(normalizeDateRange("2026-12-26","2026-12-24","from"),{from:"2026-12-26",to:"2026-12-26"});
  assert.deepEqual(normalizeDateRange("2026-12-26","2026-12-24","to"),{from:"2026-12-24",to:"2026-12-24"});
  assert.deepEqual(normalizeDateRange("2026-12-24","2026-12-26","from"),{from:"2026-12-24",to:"2026-12-26"});
  assert.deepEqual(normalizeDateRange("","2026-12-26","from"),{from:"",to:"2026-12-26"});
  assert.equal(matchesColumn("DEMO-VDI01"," vdi "),true);assert.equal(matchesColumn("DEMO-PC01","vdi"),false);
});
test("Ctrl dragging must retain modifier, valid pointer and a distinct widget target",()=>{
  const g={widget:"trend",pointerId:1,x:0,y:0},e={pointerId:1,ctrlKey:true,clientX:10,clientY:10};
  assert.equal(ctrlDropTarget(g,e,"table"),"table");assert.equal(ctrlDropTarget(g,{...e,ctrlKey:false},"table"),null);
  assert.equal(ctrlDropTarget(g,{...e,pointerId:2},"table"),null);assert.equal(ctrlDropTarget(g,e,"trend"),null);
  assert.equal(ctrlDropTarget(g,{...e,clientX:1,clientY:1},"table"),null);
});

test("POLL zero evidence is not unknown; invalid evidence fails closed",()=>{
  const row={...structuredClone(reportData.metrics[0]),value:0};
  assert.deepEqual(estimatePollUsage([row]),{deviceMinutes:0,userMinutes:0,sessionCount:0,sessions:[]});
  assert.equal(estimatePollUsage([{...row,value:null}]).userMinutes,null);
  for(const patch of [{value:2},{coverage:0},{coverage:2},{quality:"conflict"},{day_status:"incomplete"}])
    assert.throws(()=>estimatePollUsage([{...row,...patch}]));
});
test("late POLL slot bridges two estimates irrespective of arrival order; provisional retained",()=>{
  const r=structuredClone(reportData.metrics[0]),slot=(minute,day_status="closed")=>({...r,day_status,period:{from:new Date(Date.UTC(2026,11,25,8,minute-5)).toISOString(),to:new Date(Date.UTC(2026,11,25,8,minute)).toISOString()}});
  const a=slot(25),b=slot(35),bridge=slot(30,"provisional");
  assert.equal(estimatePollUsage([b,a]).sessionCount,2);
  const e=estimatePollUsage([b,a,bridge]);
  assert.deepEqual(e,estimatePollUsage([bridge,a,b]));
  assert.equal(e.sessionCount,1);assert.equal(e.deviceMinutes,15);assert.equal(e.sessions[0].preliminary,true);
});
test("user trend, heat and cross-matrix union across concurrent software and PC/VDI",()=>{
  const base=structuredClone(reportData.metrics[0]),record=(product_id,user_id,device_id,minute,value=1)=>({...base,dimensions:{product_id,user_id,device_id},period:{from:new Date(Date.UTC(2026,11,25,8,minute-5)).toISOString(),to:new Date(Date.UTC(2026,11,25,8,minute)).toISOString()},value,day_status:"closed"});
  const metrics=[record("CAD","U1","PC",25),record("CAD","U1","VDI",25),record("CAD2","U1","PC",25),record("CAD","U2","PC",25),record("CAD","U2","PC",30)];
  const m=buildReport({data_mode:"fixture",business_day:"2026-12-26",metrics},{...rf,from:"2026-12-25",to:"2026-12-26"},"users");
  assert.deepEqual(m.groups.map(g=>[g.name,g.usage.userMinutes,g.usage.deviceMinutes]),[["U2",10,10],["U1",5,15]]);
  assert.equal(m.total.userMinutes,15);assert.equal(m.usage.userMinutes,15);
  assert.equal(reportMeasure(m.trend[0],"estimated-user-hours"),15/60);assert.equal(reportMeasure(m.trend[0],"estimated-hours"),25/60);
  assert.equal(reportMeasure(m.trend[1],"estimated-user-hours"),null);
  assert.equal(m.matrix.find(r=>r.name==="U1").cells[0].userMinutes,5);
  const cross=m.crossMatrix;assert.equal(cross.rows.find(r=>r.name==="U1").cells[cross.columns.indexOf("CAD")].userMinutes,5);
  assert.equal(reportTrendSeries(m,[0,1])[0].points[0].userMinutes,10);
  assert.throws(()=>reportMeasure({...m.trend[0],userMinutes:50},"estimated-user-hours"));
});

import {pairedCorrelation} from "../web/multi-charts.mjs";
test("c57 correlation matrix uses only paired known readings and reports sample counts",()=>{
  const c=catalog.find(r=>r.id==="c57");assert.equal(c.renderer,"product-correlation");
  assert.equal(validateSettings({chart:"c57"},catalog).chart,"c57");
  const m=prepareMulti(c.renderer,multiRows),{ctx,calls}=fakeCanvas();
  assert.equal(m.correlation.length,3);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    assert.equal(m.correlation[i][j].n,m.correlation[j][i].n);
    const a=m.correlation[i][j].value,b=m.correlation[j][i].value;
    if(a===null)assert.equal(b,null);else assert.ok(Math.abs(a-b)<1e-12);
  }
  const result=drawMulti(ctx,640,300,m,defaultSettings,{fg:"#fff",line:"#aaa",unit:"process",tr:k=>k});
  assert.ok(calls.length>10);assert.match(result.text,/pair counts by cell/);
});
test("correlation exact positive and negative relation, zero variance, missing and count limits",()=>{
  const a=[1,2,null,4,0],b=[2,4,100,8,0];assert.deepEqual(pairedCorrelation(a,b),{n:4,value:1});
  assert.equal(pairedCorrelation([0,1,2],[4,2,0]).value,-1);
  assert.deepEqual(pairedCorrelation([1,1,1],[1,2,3]),{n:3,value:null});
  assert.deepEqual(pairedCorrelation([1,null,2],[2,5,4]),{n:2,value:null});
  assert.throws(()=>pairedCorrelation([1],[1,2]));
});

import {createSourceFixture,processColumns,utilityColumns,dataTables,filterEvents,selectSourceRows,tablePage,utilitySummary,executiveSummary} from "../web/source-data.mjs";
const sourceFixture=createSourceFixture();
test("raw source fields and privacy: all five agent fields preserved in 20-field projection",()=>{
  assert.equal(processColumns.length,20);assert.equal(utilityColumns.length,8);
  assert.equal(sourceFixture.processes.length,237940);assert.equal(sourceFixture.utilities.length,46592);
  assert.equal(sourceFixture.products.length,23);
  const raw=createAgentFixture();
  raw.forEach((r,i)=>{const p=sourceFixture.processes[i];assert.deepEqual([p.time,p.user,p.device,p.process,p.cpu],[r.sample_time,r.user_name,r.computer_name,r.executable_name,r.cpu_percent]);assert.equal(p.eventId,"fixture-agent-"+i);assert.equal(p.foreground,null);assert.equal(p.window,null);assert.match(p.account,/^DEMO\\DEMO-U\d+$/)});
  assert.ok(sourceFixture.products.every(p=>p.status==="fixture-synthetic-entitlement"&&Number.isInteger(p.purchased)&&p.purchased>0));
  assert.ok(sourceFixture.utilities.every(r=>/^DEMO-U\d+$/.test(r.user)&&/^DEMO-(?:CAD|SPI|SPPID|SPID)-PC\d+$/.test(r.device)));
});
test("source table scope and source isolation, unavailable diagnostic records stay empty",()=>{
  for(const key of ["guard","sessions","flex"]){const rows=selectSourceRows(sourceFixture,reportData,key,rf);assert.equal(rows.length,4320);assert.ok(rows.every(r=>r.source===dataTables[key].channel))}
  for(const key of ["logs","queries"])assert.deepEqual(selectSourceRows(sourceFixture,reportData,key,rf),[]);
  const rows=selectSourceRows(sourceFixture,reportData,"processes",{...rf,product:"AutoCAD",from:"2026-12-25",to:"2026-12-25"});
  assert.ok(rows.length>0&&rows.every(r=>r.product==="AutoCAD"&&r.date==="2026-12-25"));
  assert.throws(()=>selectSourceRows({...sourceFixture,data_mode:"observed"},reportData,"processes",rf));
  assert.throws(()=>filterEvents(sourceFixture.processes,{...rf,from:"2027-01-01"}));
});
test("source table filters before pagination, zero and null preserve identity",()=>{
  const rows=Array.from({length:120},(_,i)=>({eventId:"id-"+i,cpu:i===119?0:i,window:null}));
  const p=tablePage(rows,processColumns,{eventId:"ID-119",cpu:"0"},{key:"cpu",direction:1},9,25);
  assert.equal(p.total,1);assert.equal(p.page,0);assert.equal(p.rows[0].cpu,0);
  const all=tablePage(rows,processColumns,{},{key:"cpu",direction:-1},0,25);
  assert.equal(all.rows[0].cpu,118);assert.equal(all.last,4);
  assert.throws(()=>tablePage(rows,processColumns,{bogus:"x"},{key:"cpu",direction:1},0,25));
  assert.throws(()=>tablePage(rows,processColumns,{},{key:"cpu",direction:0},0,25));
});
test("utility event independent grouping reconciles every dimension and filters",()=>{
  const rows=selectSourceRows(sourceFixture,reportData,"utilities",rf,{location:"DEMO-LOC-01",project:"DEMO-PROJECT-01"});
  assert.ok(rows.length>0&&rows.every(r=>r.location==="DEMO-LOC-01"&&r.project==="DEMO-PROJECT-01"));
  const s=utilitySummary(rows);assert.equal(s.total,rows.length);
  for(const group of Object.values(s.groups))assert.equal(group.reduce((a,b)=>a+b[1],0),rows.length);
  const hour=s.groups.hour[0][0];assert.ok(filterEvents(rows,rf,{hour}).every(r=>r.time.slice(11,13)===hour));
});
test("24 executive metrics with separate unknown and reconciled POLL hours",()=>{
  const s=executiveSummary(reportData,sourceFixture,rf);
  assert.equal(s.cards.length,24);assert.equal(s.observations,39301);assert.equal(s.deviceMinutes,196505);assert.equal(s.cards[3],3275.08);
  for(const i of [4,8,12,13,21])assert.ok(Number.isFinite(s.cards[i]));
  const userScoped=executiveSummary(reportData,sourceFixture,{...rf,user:"DEMO-U01"});assert.ok(Number.isFinite(userScoped.cards[4]));assert.ok(Number.isFinite(userScoped.cards[8]));assert.equal(userScoped.cards[12],null);assert.equal(userScoped.licenseAverage,null);assert.deepEqual(userScoped.licenseRanking,[]);
  const noLicenseEvidence=executiveSummary(reportData,{...sourceFixture,licenseSamples:[]},rf);assert.deepEqual(noLicenseEvidence.cards,s.cards);assert.equal(noLicenseEvidence.licenseAverage,null);assert.deepEqual(noLicenseEvidence.licenseRanking,[]);
  assert.equal(s.cards[1],31);assert.equal(s.cards[2],54);assert.ok(s.provisional);
  const empty=executiveSummary(reportData,sourceFixture,{...rf,product:"nonexistent"});
  assert.equal(empty.cards[3],null);assert.deepEqual(empty.short,[null,null,null,null]);
});
test("executive concurrency deduplicates user across devices and programs",()=>{
  const base=structuredClone(reportData.metrics[0]),record=(product_id,user_id,device_id,minute)=>({...base,dimensions:{product_id,user_id,device_id},period:{from:new Date(Date.UTC(2026,11,25,8,minute-5)).toISOString(),to:new Date(Date.UTC(2026,11,25,8,minute)).toISOString()},value:1,day_status:"closed"});
  const rows=[record("AutoCAD","DEMO-U01","DEMO-PC01",5),record("AutoCAD","DEMO-U01","DEMO-VDI01",5),record("Revit","DEMO-U01","DEMO-PC01",5),record("Revit","DEMO-U02","DEMO-PC02",10)];
  const s=executiveSummary({...reportData,metrics:rows},sourceFixture,rf);
  assert.equal(s.deviceMinutes,20);assert.equal(s.cards[16],2);assert.equal(s.cards[17],1);assert.equal(s.cards[20],2);assert.equal(s.short[3],4);
});

import {defaultExecutiveConfig,validateExecutiveConfig,moveExecutiveCard,executivePresentation} from "../web/executive-settings.mjs";
import {defaultSourceProfile,validateSourceProfile,encodeSourceProfile,decodeSourceProfile,exportSourceCsv} from "../web/source-profile.mjs";
test("executive legacy page migration and versioned publication preserves original configuration",()=>{
 const config=defaultReportConfig();delete config.pages.analytics.executive;config.pages.analytics.widgets.trend.height=480;
 const h=decodeReportHistory(JSON.stringify(config)),p=reportPublished(h).config;assert.equal(p.pages.analytics.widgets.trend.height,480);assert.deepEqual(p.pages.analytics.executive,defaultExecutiveConfig());
 const draft=structuredClone(p);draft.pages.analytics.executive.columns=3;draft.pages.analytics.executive.cards["kpi-1"].titleRu="Портфель";
 const n=publishReportHistory(h,draft,1);assert.equal(reportPublished(h).config.pages.analytics.executive.columns,4);assert.equal(reportPublished(n).config.pages.analytics.executive.columns,3);
 assert.deepEqual(importReportProfile(exportReportProfile(n)),reportPublished(n).config);
 assert.deepEqual(previewReportRevision(n,1),p);
});
test("executive visible order and localized captions retain metric identity and null",()=>{
 let c=defaultExecutiveConfig();c.cards["kpi-1"].visible=false;c.cards["kpi-5"].titleRu="Лицензии";c.cards["kpi-5"].color="#112233";c.cards["kpi-5"].fontSize=30;c=moveExecutiveCard(c,"kpi-5",-1);
 const v=Array.from({length:24},(_,i)=>i);v[4]=null;
 const p=executivePresentation(c,v,"ru"),k=p.find(x=>x.id==="kpi-5");
 assert.equal(p.length,23);assert.equal(k.index,4);assert.equal(k.value,null);assert.equal(k.title,"Лицензии");assert.equal(k.color,"#112233");assert.equal(k.fontSize,30);assert.notEqual(k.label,k.title);assert.equal(p[2].id,"kpi-5");
 assert.notEqual(executivePresentation(c,v,"en").find(x=>x.id==="kpi-5").title,"Лицензии");
});
test("executive rejects unsafe or malformed configuration and invalid metric bindings",()=>{
 for(const patch of [{columns:5},{order:Array(24).fill("kpi-1")},{extra:true}])assert.throws(()=>validateExecutiveConfig({...defaultExecutiveConfig(),...patch}));
 for(const patch of [{color:"url(https://example.invalid)"},{fontSize:100},{titleRu:"x\n"},{metric:"licenses"},{visible:"yes"}]){const c=defaultExecutiveConfig();Object.assign(c.cards["kpi-1"],patch);assert.throws(()=>validateExecutiveConfig(c))}
 const c=defaultExecutiveConfig();for(const w of Object.values(c.cards))w.visible=false;assert.throws(()=>validateExecutiveConfig(c));
 assert.throws(()=>moveExecutiveCard(defaultExecutiveConfig(),"missing",1));assert.throws(()=>executivePresentation(defaultExecutiveConfig(),[],"ru"));
});
test("source table profile roundtrip and independent table/namespace compatibility",()=>{
 const p=defaultSourceProfile("processes");p.visible=["cpu","product"];p.sort={key:"cpu",direction:1};p.query={product:"AutoCAD"};p.size=100;
 assert.deepEqual(decodeSourceProfile("processes",encodeSourceProfile("processes",p)),p);
 assert.throws(()=>decodeSourceProfile("utilities",encodeSourceProfile("processes",p)));
 for(const patch of [{visible:[]},{visible:["cpu","cpu"]},{query:{account:"x"}},{size:500},{sort:{key:"device",direction:1}},{live:true}])assert.throws(()=>validateSourceProfile("processes",{...p,...patch}));
 assert.throws(()=>decodeSourceProfile("processes"," ".repeat(16385)));
});
test("source CSV matches full filtered and sorted rows before pagination, with metadata",()=>{
 const p=defaultSourceProfile("processes");p.visible=["cpu","product","eventId"];p.sort={key:"cpu",direction:1};p.query={product:"AutoCAD"};p.size=25;
 const rows=selectSourceRows(sourceFixture,reportData,"processes",rf),matches=rows.filter(r=>r.product.includes("AutoCAD"));
 const csv=exportSourceCsv(sourceFixture,reportData,"processes",rf,{},p),lines=csv.trimEnd().split("\r\n");
 assert.equal(lines.length,matches.length+1);assert.ok(matches.length>25);assert.match(lines[0],/"data_mode","table","source_scope"/);assert.match(lines[0],/"cpu","product","eventId"$/);
 assert.ok(lines.slice(1).every(r=>r.includes('"fixture","processes","POLL"')&&r.includes('"AutoCAD"')));
 assert.match(lines[1],/,"0","AutoCAD"/);assert.match(exportSourceCsv(sourceFixture,reportData,"processes",{...rf,product:"Inventor",from:"2026-12-26"},{},defaultSourceProfile("processes")),/"provisional"/);assert.doesNotMatch(lines[0],/"account"/);
});
test("source CSV scope isolation, null values and formula defense; no real export",()=>{
 let p=defaultSourceProfile("utilities");p.visible=["utility","location"];p.sort={key:"utility",direction:1};
 const scope={location:"DEMO-LOC-01"};const csv=exportSourceCsv(sourceFixture,reportData,"utilities",rf,scope,p);assert.ok(csv.trimEnd().split("\r\n").slice(1).every(r=>r.endsWith('"DEMO-LOC-01"')));
 const synthetic={...sourceFixture,utilities:[{...sourceFixture.utilities.find(r=>r.time.slice(0,10)>=rf.from),utility:'  =1+1',location:null}]};
 const safe=exportSourceCsv(synthetic,reportData,"utilities",rf,{},p);assert.match(safe,/"'  =1\+1",""/);
 assert.throws(()=>exportSourceCsv({...sourceFixture,data_mode:"observed"},reportData,"utilities",rf,{},p));
 assert.throws(()=>exportSourceCsv(sourceFixture,reportData,"logs",rf,{},defaultSourceProfile("logs")));
 const guard=exportSourceCsv(sourceFixture,reportData,"guard",rf,{},defaultSourceProfile("guard"));assert.match(guard,/"fixture","guard","GUARD"/);assert.doesNotMatch(guard,/"SESS-FLEX"/);
});

import {defaultAgentProposal,validateAgentProposal,decodeAgentProposal} from "../web/agent-policy.mjs";
import {reportGridPositions,setReportPosition} from "../web/report-settings.mjs";
import {heatMeasure,periodConcurrentPeak,dailyConcurrentPresence,concurrentUsersByDay,concurrentUserDayPoints} from "../web/report-model.mjs";
test("agent whitelist proposal local contract validates program IDs and fixed 5m UTC",()=>{
 const p=defaultAgentProposal(sourceFixture);assert.equal(p.schedule.pollSeconds,300);assert.ok(p.programs.every(x=>!x.enabled));p.programs[0].enabled=true;
 assert.deepEqual(decodeAgentProposal(JSON.stringify(p),sourceFixture),p);
 for(const mutate of [q=>q.schedule.pollSeconds=301,q=>q.schedule.timeZone="invalid",q=>q.programs[0].executable="../a.exe",q=>q.programs[0].id="unknown",q=>{q.programs[1].enabled=true;q.programs[1].executable=q.programs[0].executable},q=>q.sync.maxEventsPerBatch=0,q=>q.endpoint="https://example.invalid"]){const q=structuredClone(p);mutate(q);assert.throws(()=>validateAgentProposal(q,sourceFixture))}
 assert.throws(()=>defaultAgentProposal({...sourceFixture,data_mode:"observed"}));
});
test("report grid coordinates derive from validated order and span, manual and drag order agree",()=>{
 const page=defaultReportPage("programs"),before=reportGridPositions(page,"programs");
 assert.equal(before.heat.position,1);assert.equal(before.ranking.position,2);const next=setReportPosition(page,"programs","ranking",3);
 assert.equal(reportGridPositions(next,"programs").ranking.position,3);assert.equal(reportGridPositions(page,"programs").ranking.position,2);
 const wide=toggleReportWidgetWidth(next,"programs","ranking"),p=reportGridPositions(wide,"programs").ranking;assert.equal(p.span,2);assert.equal(p.column,1);
 assert.throws(()=>setReportPosition(page,"programs","ranking",0));
});
test("heatmap counts estimated session starts integer, hours remain explicitly distinct; unknown stays null",()=>{
 const m=buildReport(reportData,rf,"programs");
 for(const g of m.matrix)for(const c of g.cells){const value=heatMeasure(c,true,"sessions");assert.ok(value===null||Number.isSafeInteger(value));assert.equal(heatMeasure(c,true,"hours"),c.known?c.positive*5/60:null)}
 for(const g of m.groups.slice(0,12)){const row=m.matrix.find(x=>x.name===g.name);assert.equal(row.cells.reduce((a,c)=>a+(c.sessionStarts??0),0),g.usage.sessionCount)}
 assert.equal(heatMeasure({known:0},true,"sessions"),null);assert.equal(heatMeasure({known:1,positive:0},false,"sessions"),0);
});
test("four stacked charts use aligned POLL data, unknown omitted and 100% denominator checked",()=>{
 const rows=filterRows(data,{...f,product:""});for(const [id,type] of [["c4","stacked-area"],["c8","stacked-bar"],["c9","stacked-percent-bar"],["c92","stacked-percent-line"]]){
  const e=catalog.find(x=>x.id===id);assert.equal(e.renderer,type);assert.equal(e.status,"fixture-renderer");const m=prepareMulti(type,rows);assert.ok(m.stacks.some(x=>x===null));assert.ok(m.stacks.some(Boolean));
  for(const s of m.stacks.filter(Boolean))assert.ok(Math.abs(s.segments.at(-1).high-(type.includes("percent")?100:s.sum))<1e-9);
  const {ctx,calls}=fakeCanvas();assert.ok(drawMulti(ctx,640,300,m,defaultSettings,{fg:"#fff",line:"#aaa",unit:"process",tr:k=>k}).text);assert.ok(calls.length>10)
 }
 const zero=rows.map(r=>({...r,value:r.value===null?null:0}));assert.ok(prepareMulti("stacked-percent-bar",zero).stacks.every(x=>x===null));
 assert.throws(()=>prepareMulti("stacked-bar",filterRows(data,{...f,channel:"GUARD",product:""})));
});

import {extraTypes,prepareExtra,drawExtra} from "../web/extra-charts.mjs";
import {defaultSectionLayout,validateSectionLayout,moveSection,sectionPosition} from "../web/section-layout.mjs";
const newExtra=catalog.filter(c=>extraTypes.includes(c.renderer));
for(const c of newExtra)test(c.id+" additional native chart fixture model and Canvas calls",()=>{
 const m=prepareExtra(c.renderer,multiRows);
 assert.equal(c.status,"fixture-renderer");assert.ok(m.known>0);
 assert.equal(m.intersections.reduce((a,x)=>a+x.count,0),m.complete.length);
 assert.ok(m.hist.every(h=>h.values.reduce((a,x)=>a+x.count,0)===h.known));
 const {ctx,calls}=fakeCanvas();const note=drawExtra(ctx,660,340,m,defaultSettings,{fg:"#ffffff",line:"#aaaaaa",unit:"process",tr:x=>x});
 assert.ok(note.includes("known"));assert.ok(calls.length>0);
});
test("additional chart evidence retains unknown gaps, two product scope and strict validation",()=>{
 const m=prepareExtra("venn-two",multiRows);assert.equal(m.names.length,2);assert.equal(m.pairLimited,true);
 assert.ok(m.complete.every(p=>p.values.every(v=>v!==null)));
 assert.throws(()=>prepareExtra("radar",multiRows.filter(r=>r.dimensions.product_id===multiRows[0].dimensions.product_id)));
 assert.throws(()=>prepareExtra("streamgraph",filterRows(data,{...f,channel:"GUARD",product:""})));
 assert.throws(()=>prepareExtra("upset",[multiRows[0],multiRows[0]]));
});
test("utility form layout validates exact widget identity and derives grid coordinates",()=>{
 const p=defaultSectionLayout("utilityAnalytics"),m=moveSection("utilityAnalytics",p,"heat",-1);
 assert.notDeepEqual(m.order,p.order);assert.equal(sectionPosition("utilityAnalytics",p).kpis.span,2);
 m.items.hour.visible=false;assert.equal(sectionPosition("utilityAnalytics",m).hour,undefined);
 assert.throws(()=>validateSectionLayout("utilityAnalytics",{...m,order:m.order.slice(1)}));
 m.items.kpis.height=17;assert.throws(()=>validateSectionLayout("utilityAnalytics",m));
});

import {chooseCatalogScope} from "../web/catalog-preview.mjs";
test("all implemented catalog entries have a real compatible fixture preview, no state mutation",()=>{
 const before=JSON.stringify(data);
 for(const c of catalog.filter(c=>c.status==="fixture-renderer")){
  const settings=validateSettings({chart:c.id,cusumTarget:c.id==="c119"?5:null},catalog);
  const preview=chooseCatalogScope(data,c,settings);
  assert.ok(preview.rows.some(r=>r.value!==null),c.id);assert.equal(preview.f.channel,"POLL");
 }
 assert.equal(JSON.stringify(data),before);
 assert.throws(()=>chooseCatalogScope(data,catalog[25],defaultSettings));
});

import {indexFixtureData} from "../web/model.mjs";
test("indexed immutable fixture filtering equals traditional filtering in all channels and scopes",()=>{
 const copy=structuredClone(data);indexFixtureData(copy);assert.ok(Object.isFrozen(copy.metrics[0].period));assert.throws(()=>{copy.metrics[0].value=99});
 for(const channel of ["POLL","GUARD","SESS-COUNT","SESS-FLEX"])for(const product of ["",f.product])assert.deepEqual(filterRows(copy,{...f,channel,product}),filterRows(data,{...f,channel,product}));
 const mutable=structuredClone(data);const first=filterRows(mutable,f);first[0].value=123;assert.equal(filterRows(mutable,f)[0].value,123);
});

test("bullet target is explicit and portable; reject out of range target",()=>{const c=validateSettings({chart:"c23",bulletTarget:75},catalog);assert.equal(c.bulletTarget,75);for(const v of [-1,101,null,"80"])assert.throws(()=>validateSettings({chart:"c23",bulletTarget:v},catalog))});

// T35: read-only indexed evidence shares exact session materialization across report views.
test("immutable indexed reports share POLL sessions, mutable fixture bypasses cache",()=>{
 const fixed=indexFixtureData(structuredClone(reportData));
 const programs=buildReport(fixed,rf,"programs"),users=buildReport(fixed,rf,"users"),computers=buildReport(fixed,rf,"computers");
 assert.strictEqual(programs.usage,users.usage);assert.strictEqual(users.usage,computers.usage);
 assert.strictEqual(users,buildReport(fixed,rf,"users"));
 assert.equal(programs.usage.userMinutes,users.usage.userMinutes);
 assert.equal(users.usage.sessionCount,computers.usage.sessionCount);
 const mutable=structuredClone(reportData),a=buildReport(mutable,rf,"users"),b=buildReport(mutable,rf,"users");
 assert.notStrictEqual(a,b);assert.notStrictEqual(a.usage,b.usage);
});

test("heat first by default, but deliberate old layout survives every validation and publish",()=>{
 const page=defaultReportPage("programs");
 assert.equal(page.widgets.heat.metric,"concurrent");
 const moved=setReportPosition(page,"programs","heat",3);
 assert.deepEqual(moved.order.slice(0,3),["ranking","trend","heat"]);
 assert.deepEqual(validateReportPage(moved,"programs").order,moved.order);
 const config=updateReportPage(defaultReportConfig(),"programs",moved);
 assert.deepEqual(decodeReportConfig(JSON.stringify(config)).pages.programs.order,moved.order);
 for(const metric of ["concurrent","sessions","hours","positive"]){
  const p=structuredClone(page);p.widgets.heat.metric=metric;
  assert.equal(validateReportPage(p,"programs").widgets.heat.metric,metric);
 }
 const user=defaultReportPage("users");user.widgets.heat.metric="concurrent";
 assert.throws(()=>validateReportPage(user,"users"));
});
test("daily and period concurrent peak counts PC/VDI separately, unique users once, zero differs from missing",()=>{
 const template=structuredClone(scopedPollRows[0]);
 const make=(date,min,product,user,device,value)=>{const start=Date.parse(date)+min*60000;return {...template,dimensions:{product_id:product,user_id:user,device_id:device},period:{from:new Date(start).toISOString(),to:new Date(start+300000).toISOString()},value,day_status:"closed"}};
 const a="2026-12-23",b="2026-12-24",c="2026-12-25";
 const metrics=[make(a,500,"CAD","U","PC",1),make(a,500,"CAD","U","VDI",1),make(a,500,"OTHER","V","PC",1),make(a,505,"CAD","U","PC",1),make(b,500,"CAD","U","PC",0),make(c,500,"CAD","U","PC",null)];
 const d={data_mode:"fixture",business_day:"2026-12-26",metrics},f={...rf,from:a,to:c};
 const m=buildReport(d,f,"programs"),cells=m.matrix.find(g=>g.name==="CAD").cells;
 assert.deepEqual(cells.map(x=>heatMeasure(x,true,"concurrent")),[2,0,null]);
 assert.deepEqual(m.groups.find(g=>g.name==="CAD").dailyPeaks,[{date:a,peak:2,provisional:false},{date:b,peak:0,provisional:false}]);
 const provisional={...make("2026-12-26",500,"CAD","U","PC",1),day_status:"provisional"};
 const recent=buildReport({...d,metrics:[...metrics,provisional]},{...f,to:"2026-12-26"},"programs");
 assert.equal(recent.groups.find(g=>g.name==="CAD").dailyPeaks.at(-1).provisional,true);
 assert.equal(heatMeasure(m.crossMatrix.rows.find(g=>g.name==="CAD").cells[m.crossMatrix.columns.indexOf("U")],true,"concurrent"),2);assert.equal(heatMeasure(m.crossMatrix.rows.find(g=>g.name==="CAD").cells[m.crossMatrix.columns.indexOf("V")],true,"concurrent"),null);
 assert.equal(periodConcurrentPeak(cells),2);assert.equal(periodConcurrentPeak([cells[1]]),0);assert.equal(periodConcurrentPeak([cells[2]]),null);
 assert.equal(dailyConcurrentPresence(d,f,"CAD",a).peak,2);
 assert.equal(dailyConcurrentPresence(d,f,"CAD",b).peak,0);
 assert.equal(dailyConcurrentPresence(d,f,"CAD",c).peak,null);
 const users=concurrentUsersByDay(d,f);
 assert.deepEqual(users.map(x=>x.peak),[2,0,null]);
 const points=concurrentUserDayPoints(users[0]);assert.equal(points[100].count,2);assert.deepEqual(points[100].users,["U","V"]);assert.equal(points[99].count,null);
 assert.equal(heatMeasure(cells[0],true,"sessions"),2);
 assert.equal(heatMeasure(cells[0],true,"hours"),.25);
 assert.throws(()=>heatMeasure({known:1,concurrentPeak:1.5},true,"concurrent"));
});

test("synthetic annual scenario distinguishes actual zero gap from two forecast shortages and one monthly rental candidate",()=>{
 const annual=buildReport(reportData,{...rf,from:"2025-12-27"},"programs");
 const forecasts=licenseForecast(annual,sourceFixture,reportData.business_day,3);
 assert.equal(forecasts.length,sourceFixture.products.length);
 assert.ok(forecasts.every(x=>x.purchaseSource==="synthetic"));
 assert.deepEqual(forecasts.filter(x=>x.actualGap>0).map(x=>x.product),[]);
 assert.deepEqual(forecasts.filter(x=>x.forecastGap>0).map(x=>[x.product,x.actualGap,x.forecastGap,x.purchased,x.annualMax,x.forecast]).sort(),[["Inventor",0,1,5,5,6],["SolidWorks",0,1,5,5,6]]);
 assert.deepEqual(forecasts.filter(x=>x.rentalRecommended).map(x=>x.product),["Revit"]);
});
