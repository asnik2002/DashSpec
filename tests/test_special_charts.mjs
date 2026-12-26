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
