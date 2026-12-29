import test from "node:test";
import assert from "node:assert/strict";
import {specialIds,specialFields,technicalFixture,prepareSpecial,drawSpecial} from "../web/special-charts.mjs";
import {aggregatePollStream} from "../web/poll-stream-aggregate.mjs";
import {estimatePollUsage} from "../web/poll-usage.mjs";
import {readFileSync} from "node:fs";
const catalog=JSON.parse(readFileSync(new URL("../web/catalog.json",import.meta.url)));
for(const [id,type] of Object.entries(specialIds))test(id+" technical model + Canvas calls",()=>{
 const c=catalog.find(x=>x.id===id);assert.equal(c.status,"technical-renderer");assert.deepEqual(c.required_fields,specialFields[type]);assert.equal(c.acceptance,"NOT RUN");
 const r=technicalFixture(type),m=prepareSpecial(type,r);assert.notEqual(m.rows,r);
 const calls=[];const ctx=new Proxy({}, {get(t,k){return t[k]??((...args)=>{for(const a of args)if(typeof a==="number")assert.ok(Number.isFinite(a));calls.push(k)})}});
 drawSpecial(ctx,m,800,420,{showValues:true});assert.ok(calls.length>10);assert.ok(calls.includes("fill")||calls.includes("fillRect")||calls.includes("stroke"));
 const bad=structuredClone(r);delete bad[0][specialFields[type][0]];assert.throws(()=>prepareSpecial(type,bad));
});
test("typed input rejection and paired difference",()=>{assert.throws(()=>prepareSpecial("ohlc",[{time:1,open:4,close:3,low:5,high:7}]));assert.throws(()=>prepareSpecial("geoheat",[{latitude:91,longitude:3,value:2}]));assert.throws(()=>prepareSpecial("gantt",[{entity:"A",start:2,end:1}]));assert.throws(()=>prepareSpecial("forest",[{label:"A",estimate:2,lower:3,upper:5}]));const m=prepareSpecial("bland",[{a:4,b:2},{a:6,b:4}]);assert.equal(m.bias,2);assert.equal(m.sd,0);assert.equal(m.lower,2)});
const row=(slot,u,d,value,product="P")=>({source:{channel_id:"POLL",source_id:"SRC-POLL"},authorization_context:"fixture-only",definition_version:"fixture-poll-presence-v2",period:{from:new Date((slot-1)*300000).toISOString(),to:new Date(slot*300000).toISOString()},dimensions:{product_id:product,user_id:u,device_id:d},day_status:"closed",quality:"confirmed",coverage:1,value});
test("stream matches full estimator with PC/VDI overlap, unknown, gaps and zeros",()=>{const r=[row(1,"U","D",1),row(1,"U","V",1),row(2,"U","D",1),row(2,"U","V",null),row(3,"U","D",0),row(4,"U","V",1),row(5,"U","V",1)];const a=aggregatePollStream(r),b=estimatePollUsage(r);for(const k of ["deviceMinutes","userMinutes","sessionCount"])assert.equal(a[k],b[k]);assert.equal(a.deviceMinutes,25);assert.equal(a.userMinutes,20);assert.equal(a.sessionCount,3);assert.throws(()=>aggregatePollStream([...r,r[0]]));assert.throws(()=>aggregatePollStream([r[0],r[0]]));assert.equal(aggregatePollStream([row(1,"U","D",null)]).deviceMinutes,null);assert.equal(aggregatePollStream([row(1,"U","D",0)]).deviceMinutes,0)});
import {defaultSectionLayout,sectionPosition,moveSection,validateSectionLayout} from "../web/section-layout.mjs";
test("registered layouts for remaining forms are independent and maintain valid positions",()=>{for(const v of ["sources","editor","compare","catalog","agent"]){const p=defaultSectionLayout(v),n=p.order.length;assert.equal(Object.keys(sectionPosition(v,p)).length,n);if(n>1){const q=moveSection(v,p,p.order[0],1);assert.equal(q.order[1],p.order[0]);assert.equal(sectionPosition(v,q)[p.order[0]].row,2)}for(const id of p.order)p.items[id].visible=false;assert.throws(()=>validateSectionLayout(v,p))}});

import {ganttDay} from "../web/poll-gantt.mjs";
import {catalogStyle,readCatalogStyle,saveCatalogStyle,resetCatalogStyle} from "../web/catalog-style.mjs";
import {dropSection,sectionDragTarget} from "../web/section-layout.mjs";
test("stream detailed output is identical to reference session estimator",()=>{
 const r=[row(1,"U","PC",1),row(1,"U","VDI",1),row(2,"U","PC",1),{...row(2,"U","VDI",1),day_status:"provisional"},row(3,"U","PC",null),row(4,"U","PC",1),row(5,"U","PC",0)];
 const a=aggregatePollStream(r,{collectSessions:true}),b=estimatePollUsage(r);assert.deepEqual(a.sessions,b.sessions);
 for(const k of ["deviceMinutes","userMinutes","sessionCount"])assert.equal(a[k],b[k]);assert.equal(a.sessions.find(s=>s.identity.includes("VDI")).preliminary,true);
 assert.equal(aggregatePollStream(r).sessions,undefined);
});
test("Gantt clips midnight, preserves gaps, PC/VDI lanes and provisional state",()=>{
 const key=JSON.stringify(["P","U","PC"]),vdi=JSON.stringify(["P","U","VDI"]),s=(identity,start,end,preliminary=false)=>({identity,start,end,minutes:(Date.parse(end)-Date.parse(start))/60000,preliminary});
 const r=[s(key,"2026-12-24T23:55:00Z","2026-12-25T00:05:00Z",true),s(key,"2026-12-25T08:20:00Z","2026-12-25T08:25:00Z"),s(key,"2026-12-25T08:30:00Z","2026-12-25T08:35:00Z"),s(vdi,"2026-12-25T08:20:00Z","2026-12-25T08:30:00Z")];
 const a=ganttDay(r,"2026-12-25"),pc=a.lanes.find(x=>x.device==="PC");assert.equal(a.totalLanes,2);assert.equal(a.intervals,4);assert.equal(pc.intervals[0].clippedStart,true);assert.equal(pc.intervals[0].preliminary,true);assert.equal(pc.intervals[0].minutes,5);assert.equal(pc.intervals[1].width,5/1440*100);assert.equal(pc.intervals.length,3);
 assert.equal(ganttDay(r,"2026-12-25",{size:1,page:9}).index,1);assert.equal(ganttDay(r,"2026-12-26").intervals,0);assert.throws(()=>ganttDay([...r,r[0]],"2026-12-25"));assert.throws(()=>ganttDay(r,"2026-02-31"));
});
test("all 119 per-type style profiles persist independently and reject unsafe fields",()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 for(const entry of catalog){const p=readCatalogStyle(entry,catalog,"dark",storage);assert.equal(p.profile.fontSize,13);const n=saveCatalogStyle(entry,{...p.profile,fontSize:17,annotation:entry.id},catalog,"dark",storage);assert.equal(n.profile.annotation,entry.id)}
 assert.equal(map.size,119);
 for(const entry of catalog){const p=readCatalogStyle(entry,catalog,"light",storage);assert.equal(p.profile.annotation,entry.id);assert.equal(p.candidate.theme,"light");assert.equal(p.profile.fontSize,17)}
 const c=catalog[0];assert.throws(()=>catalogStyle(c,{__proto__:null,rows:[]},catalog));assert.throws(()=>catalogStyle(c,{rotation:181},catalog));assert.throws(()=>catalogStyle(c,{threshold:0},catalog));assert.throws(()=>catalogStyle(c,{elevation:90},catalog));assert.throws(()=>catalogStyle(c,{perspective:1},catalog));assert.equal(catalogStyle(c,{perspective:.5},catalog).profile.perspective,.5);
 resetCatalogStyle(c,catalog,"dark",storage);assert.equal(readCatalogStyle(c,catalog,"dark",storage).profile.fontSize,13);assert.equal(map.size,118);
});
test("section Ctrl drop targets visible blocks and computes durable logical coordinates",()=>{
 const p=defaultSectionLayout("editor"),q=dropSection("editor",p,"kpis","table");assert.deepEqual(q.order,["charts","table","kpis"]);assert.equal(sectionPosition("editor",q).kpis.row,3);assert.deepEqual(p.order,["kpis","charts","table"]);
 const g={id:"kpis",pointerId:2,x:0,y:0};assert.equal(sectionDragTarget(g,{pointerId:2,clientX:2,clientY:2},"table"),null);assert.equal(sectionDragTarget(g,{pointerId:3,clientX:20,clientY:10},"table"),null);assert.equal(sectionDragTarget(g,{pointerId:2,clientX:20,clientY:10},"table"),"table");q.items.table.visible=false;assert.throws(()=>dropSection("editor",q,"kpis","table"));
});
test("3D rotation and elevation alter orthographic paths; values remain finite",()=>{
 for(const type of ["bar3d","scatter3d","surface3d"]){
  const m=prepareSpecial(type,technicalFixture(type)),trace=(rotation,elevation,perspective=0)=>{const calls=[];const ctx=new Proxy({}, {get(t,k){return t[k]??((...args)=>{for(const a of args)if(typeof a==="number")assert.ok(Number.isFinite(a));if(["moveTo","lineTo","arc"].includes(k))calls.push([k,...args])})}});drawSpecial(ctx,m,800,400,{rotation,elevation,perspective,showValues:true});return calls};
  assert.notDeepEqual(trace(35,28),trace(-60,65));assert.notDeepEqual(trace(35,28),trace(35,65));assert.notDeepEqual(trace(35,28),trace(35,28,.75))
 }
});
import {defaultReportPage,validateReportPage,defaultReportConfig,validateReportConfig} from "../web/report-settings.mjs";
import {defaultReportElements,validateReportElements,reorderReportElement,reportKpiPresentation} from "../web/report-elements.mjs";
import {saveTemplate,readTemplates,loadTemplate,removeTemplate,validateTemplates} from "../web/report-templates.mjs";
import {pageReportRows,boundedFrequency} from "../web/report-window.mjs";
import {sampleQuantiles} from "../web/report-model.mjs";
test("legacy layout migrates independent Gantt and report elements without changing old widgets",()=>{
 const old=defaultReportPage("programs");old.widgets.trend.height=420;delete old.widgets.gantt;old.order=old.order.filter(x=>x!=="gantt");delete old.elements;delete old.widgets.table.pageSize;delete old.widgets.table.sessionPageSize;
 const next=validateReportPage(old,"programs");assert.equal(next.widgets.trend.height,420);assert.equal(next.widgets.table.pageSize,50);assert.equal(next.widgets.gantt.type,"gantt");assert.equal(next.widgets.gantt.pageSize,25);assert.deepEqual(next.elements,defaultReportElements());
 next.widgets.table.visible=false;assert.equal(validateReportPage(next,"programs").widgets.gantt.visible,true);next.widgets.gantt.pageSize=13;assert.throws(()=>validateReportPage(next,"programs"));
});
test("KPI and zoom settings retain metric identity and mandatory status/reset",()=>{
 const p=defaultReportElements(),pairs=[["A",1],["B",2],["Device h",3],["User h",4],["Sessions",5],["Received",6],["Preliminary",7]];
 const q=reorderReportElement(p,"kpi","deviceHours","primary1");q.kpis.deviceHours.titleRu="Расчётное время";q.kpis.primary2.visible=false;
 const a=reportKpiPresentation(q,pairs,true,"ru");assert.equal(a[0].id,"deviceHours");assert.equal(a[0].value,3);assert.equal(a[0].label,"Device h");assert.equal(a[0].title,"Расчётное время");assert.equal(a.some(x=>x.id==="primary2"),false);
 const bad=structuredClone(q);bad.kpis.provisional.visible=false;assert.throws(()=>validateReportElements(bad));const bad2=structuredClone(q);bad2.zoom.reset.visible=false;assert.throws(()=>validateReportElements(bad2));
 assert.deepEqual(reorderReportElement(p,"zoom","out","in").zoomOrder,["out","in","reset"]);assert.deepEqual(p.zoomOrder,["in","out","reset"]);
});
test("named layout templates are independent, validated and cannot contain observations or filters",()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)},c=defaultReportConfig();saveTemplate("Engineering",c,storage);c.pages.users.widgets.trend.height=400;saveTemplate("Management",c,storage);
 assert.equal(loadTemplate("Engineering",storage).pages.users.widgets.trend.height,280);assert.equal(loadTemplate("Management",storage).pages.users.widgets.trend.height,400);
 assert.throws(()=>saveTemplate("engineering",c,storage));assert.throws(()=>saveTemplate("bad\n",c,storage));assert.throws(()=>saveTemplate("Other",{...c,filters:{user:"confidential"}},storage));
 assert.equal(readTemplates(storage).items.length,2);removeTemplate("Engineering",storage);assert.equal(readTemplates(storage).items.length,1);assert.throws(()=>loadTemplate("Engineering",storage));
 assert.throws(()=>validateTemplates({schema:1,items:[{name:"X",config:c,rows:[1]}]}));assert.deepEqual(validateReportConfig(c),c);
});
test("bounded pages filter all rows before pagination and never silently drop matching records",()=>{
 const rows=Array.from({length:500},(_,i)=>i),match=x=>x%3===0;
 const a=pageReportRows(rows,{page:0,size:25,match});assert.equal(a.total,167);assert.equal(a.rows.length,25);assert.equal(a.pages,7);assert.equal(a.sourceTotal,500);
 const b=pageReportRows(rows,{page:99,size:25,match});assert.equal(b.index,6);assert.equal(b.rows.at(-1),498);assert.equal(b.rows.length,17);
 assert.equal(pageReportRows(rows,{size:50,match:()=>false}).total,0);assert.throws(()=>pageReportRows(rows,{size:1000}));
});
test("bounded frequency conserves count and nearest-rank quantiles above former 100k limit",()=>{
 const a=Array.from({length:150000},(_,i)=>i%1000),f=boundedFrequency(a,48);
 assert.equal(f.total,150000);assert.ok(f.bins.length<=48);assert.equal(f.bins.reduce((n,b)=>n+b.count,0),a.length);assert.equal(f.bins[0].min,0);assert.equal(f.bins.at(-1).max,999);assert.deepEqual(sampleQuantiles(a),{p50:499,p95:949});assert.throws(()=>boundedFrequency([null]));
});
test("P&F absolute box lattice, reversal count and Kagi swing crossing",()=>{
 const r=[10,13,12,10,9,13].map((value,time)=>({time,value})),p=prepareSpecial("pointfigure",r,{threshold:1,reversalBoxes:3});
 assert.deepEqual(p.columns.map(c=>[c.direction,c.firstBox,c.lastBox]),[[1,11,13],[-1,12,9],[1,10,13]]);assert.equal(p.boxCount,11);assert.throws(()=>prepareSpecial("pointfigure",r,{threshold:1,reversalBoxes:0}));
 const k=prepareSpecial("kagi",[10,14,11,15,10].map((value,time)=>({time,value})),{threshold:2});assert.equal(k.columns.at(-1).segments.length,2);assert.equal(k.columns.at(-1).segments.at(-1).thick,false);
});
