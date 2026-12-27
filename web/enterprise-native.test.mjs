import test from "node:test";
import assert from "node:assert/strict";
import {mountNativeReport,cancelNativeReport} from "./enterprise-native.mjs";

// Minimal DOM-call model, not browser/layout acceptance.
class El {
 constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.listeners={};this.value="";this.textContent="";}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=[...nodes]}
 insertBefore(node,other){this.children.splice(this.children.indexOf(other),0,node)}
 setAttribute(k,v){this.attributes[k]=v}
 addEventListener(k,v){this.listeners[k]=v}
}
function walk(node){return [node,...node.children.flatMap(walk)]}
test("native catalog pagination retains revision, clears report and fails closed on conflict",async()=>{
 const old=globalThis.document;globalThis.document={createElement:tag=>new El(tag)};
 const host=new El("host");const calls=[];let fail=false;let mixed=false;let reportMismatch=false;let dailyCall;let delayed=null;
 const fake={async catalog(q){
  calls.push(q);
  if(fail)throw Error("HTTP 409");
  if(delayed)await delayed;
  return {offset:q.offset,limit:q.limit,items:[{id:q.offset+17}],page_revision:"f".repeat(64),window_revision:(mixed&&q.dimension==="users"?"b":"c").repeat(64),has_more:q.offset===0};
 },async daily(q){dailyCall=q;return {items:[{slot_day:"2026-01-01",product_id:17}],page_revision:"a".repeat(64),window_revision:(reportMismatch?"b":"c").repeat(64),has_more:false}}};
 try{
  mountNativeReport(host,{scope:{from:"2026-01-01",to:"2026-01-02",channel:"POLL"},lang:"en",dataProvider:fake});
  const nodes=walk(host),token=nodes.find(x=>x.tag==="input"),catalog=nodes.find(x=>x.textContent==="Load SQL catalogs"),load=nodes.find(x=>x.textContent==="Load"),back=nodes.find(x=>x.attributes["aria-label"]==="Product · previous page"),forward=nodes.find(x=>x.attributes["aria-label"]==="Product · next page"),products=nodes.find(x=>x.tag==="select"),body=nodes.find(x=>x.tag==="tbody");
  token.value="fixture";token.listeners.input();await catalog.onclick();
  assert.equal(calls.length,3);assert.equal(forward.disabled,false);assert.equal(back.disabled,true);
  products.value="17";await load.onclick();assert.equal(body.children.length,1);assert.equal(dailyCall.window_revision,"c".repeat(64));
  await forward.onclick();assert.equal(calls.at(-1).offset,1000);assert.equal(calls.at(-1).window_revision,"c".repeat(64));assert.equal(calls.at(-1).page_revision,"f".repeat(64));assert.equal(products.value,"");assert.equal(body.children.length,0);assert.equal(back.disabled,false);assert.equal(forward.disabled,true);
  fail=true;await back.onclick();assert.equal(products.disabled,true);assert.equal(back.disabled,true);assert.equal(forward.disabled,true);
  fail=false;mixed=true;await catalog.onclick();assert.equal(products.disabled,true);mixed=false;await catalog.onclick();reportMismatch=true;await load.onclick();assert.equal(body.children.length,0);assert.equal(products.disabled,true);let resolve;delayed=new Promise(r=>resolve=r);const pending=catalog.onclick();token.value="new";token.listeners.input();resolve();await pending;assert.equal(products.disabled,true);assert.equal(products.children.length,1);
 }finally{cancelNativeReport();globalThis.document=old}
});
