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
 const c=catalog[0];assert.throws(()=>catalogStyle(c,{__proto__:null,rows:[]},catalog));assert.throws(()=>catalogStyle(c,{rotation:181},catalog));assert.throws(()=>catalogStyle(c,{threshold:0},catalog));assert.throws(()=>catalogStyle(c,{elevation:90},catalog));
 resetCatalogStyle(c,catalog,"dark",storage);assert.equal(readCatalogStyle(c,catalog,"dark",storage).profile.fontSize,13);assert.equal(map.size,118);
});
test("section Ctrl drop targets visible blocks and computes durable logical coordinates",()=>{
 const p=defaultSectionLayout("editor"),q=dropSection("editor",p,"kpis","table");assert.deepEqual(q.order,["charts","table","kpis"]);assert.equal(sectionPosition("editor",q).kpis.row,3);assert.deepEqual(p.order,["kpis","charts","table"]);
 const g={id:"kpis",pointerId:2,x:0,y:0};assert.equal(sectionDragTarget(g,{pointerId:2,clientX:2,clientY:2},"table"),null);assert.equal(sectionDragTarget(g,{pointerId:3,clientX:20,clientY:10},"table"),null);assert.equal(sectionDragTarget(g,{pointerId:2,clientX:20,clientY:10},"table"),"table");q.items.table.visible=false;assert.throws(()=>dropSection("editor",q,"kpis","table"));
});
test("3D rotation and elevation alter orthographic paths; values remain finite",()=>{
 for(const type of ["bar3d","scatter3d","surface3d"]){
  const m=prepareSpecial(type,technicalFixture(type)),trace=(rotation,elevation)=>{const calls=[];const ctx=new Proxy({}, {get(t,k){return t[k]??((...args)=>{for(const a of args)if(typeof a==="number")assert.ok(Number.isFinite(a));if(["moveTo","lineTo","arc"].includes(k))calls.push([k,...args])})}});drawSpecial(ctx,m,800,400,{rotation,elevation,showValues:true});return calls};
  assert.notDeepEqual(trace(35,28),trace(-60,65));assert.notDeepEqual(trace(35,28),trace(35,65))
 }
});
