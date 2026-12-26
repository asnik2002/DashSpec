import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {defaultSettings,validateSettings,effectiveSettings,publish,rollback,decodeHistory,parseFixtures,filterRows,summary,compare,paginate,histogram,ecdf,boxSummary} from "../web/model.mjs";
const catalog=JSON.parse(readFileSync(new URL("../web/catalog.json",import.meta.url),"utf8"));
const data=parseFixtures(JSON.parse(readFileSync(new URL("../web/fixture.json",import.meta.url),"utf8")));
const f={channel:"POLL",product:"fixture-CAD-A",user:"",device:"",from:"2026-12-21",to:"2026-12-26"};
test("119 ordered entries and explicit unsupported",()=>{assert.equal(catalog.length,119);assert.equal(new Set(catalog.map(x=>x.id)).size,119);assert.equal(catalog.filter(x=>x.status==="fixture-renderer").length,11);assert.equal(catalog.find(x=>x.id==="c26").status,"not-implemented")});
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
  assert.match(csv,/""\s*,"process"/);assert.match(csv,/"provisional"/);assert.match(csv,/"SRC-POLL","POLL"/);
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
