import test from "node:test";
import assert from "node:assert/strict";
import {mountNativeReport,cancelNativeReport} from "./enterprise-native.mjs";

import {createDataProvider} from "./enterprise-provider.mjs";
// Minimal DOM-call model, not browser/layout acceptance.
class El {
 constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.listeners={};this.value="";this.textContent="";}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=[...nodes]}
 insertBefore(node,other){this.children.splice(this.children.indexOf(other),0,node)}
 setAttribute(k,v){this.attributes[k]=v}
 get selectedOptions(){return this.children.filter(x=>x.selected)}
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
  products.children[0].selected=true;products.listeners.change();await load.onclick();assert.equal(body.children.length,1);assert.equal(dailyCall.window_revision,"c".repeat(64));
  await forward.onclick();assert.equal(calls.at(-1).offset,1000);assert.equal(calls.at(-1).window_revision,"c".repeat(64));assert.equal(calls.at(-1).page_revision,"f".repeat(64));assert.equal(products.selectedOptions.length,0);assert.equal(body.children.length,0);assert.equal(back.disabled,false);assert.equal(forward.disabled,true);
  products.children[0].selected=true;products.listeners.change();await load.onclick();assert.deepEqual(dailyCall.product_id,[17,1017]);await back.onclick();assert.deepEqual(products.selectedOptions.map(x=>x.value),["17"]);await forward.onclick();
  fail=true;await back.onclick();assert.equal(products.disabled,true);assert.equal(back.disabled,true);assert.equal(forward.disabled,true);assert.equal(load.disabled,true);const previousCall=dailyCall;await load.onclick();assert.equal(dailyCall,previousCall);
  fail=false;mixed=true;await catalog.onclick();assert.equal(products.disabled,true);mixed=false;await catalog.onclick();reportMismatch=true;await load.onclick();assert.equal(body.children.length,0);assert.equal(products.disabled,true);let resolve;delayed=new Promise(r=>resolve=r);const pending=catalog.onclick();token.value="new";token.listeners.input();resolve();await pending;assert.equal(products.disabled,true);assert.equal(products.children.length,0);
 }finally{cancelNativeReport();globalThis.document=old}
});

test("native selection is bounded across pages, clear is explicit, stale rows are not left visible",async()=>{
 const old=globalThis.document;globalThis.document={createElement:tag=>new El(tag)};
 const host=new El("host");let dailyCall,resolve;
 const fake={async catalog(q){
  return {offset:q.offset,limit:q.limit,items:Array.from({length:100},(_,i)=>({id:q.offset+i+1})),page_revision:"f".repeat(64),window_revision:"c".repeat(64),has_more:q.offset===0};
 },async daily(q){dailyCall=q;return new Promise(r=>resolve=()=>r({items:[{slot_day:"2026-01-01",product_id:1}],page_revision:"a".repeat(64),window_revision:"c".repeat(64),has_more:false}))}};
 try{
  mountNativeReport(host,{scope:{from:"2026-01-01",to:"2026-01-02",channel:"POLL"},lang:"en",dataProvider:fake});
  const nodes=walk(host),token=nodes.find(x=>x.tag==="input"),catalog=nodes.find(x=>x.textContent==="Load SQL catalogs"),load=nodes.find(x=>x.textContent==="Load"),next=nodes.find(x=>x.attributes["aria-label"]==="Product · next page"),clear=nodes.find(x=>x.attributes["aria-label"]==="Product · clear selection"),products=nodes.find(x=>x.tag==="select"),body=nodes.find(x=>x.tag==="tbody");
  token.value="fixture";token.listeners.input();await catalog.onclick();
  for(const child of products.children)child.selected=true;products.listeners.change();await next.onclick();
  products.children[0].selected=true;products.listeners.change();assert.equal(products.selectedOptions.length,0);
  let pending=load.onclick();assert.equal(dailyCall.product_id.length,100);resolve();await pending;assert.equal(body.children.length,1);
  pending=load.onclick();assert.equal(body.children.length,0);resolve();await pending;
  clear.onclick();assert.equal(body.children.length,0);assert.equal(clear.disabled,true);
  pending=load.onclick();assert.equal(dailyCall.product_id,null);resolve();await pending;
 }finally{cancelNativeReport();globalThis.document=old}
});

test("credential change invalidates unresolved report, even if provider ignores abort",async()=>{
 const old=globalThis.document;globalThis.document={createElement:tag=>new El(tag)};
 const host=new El("host"),requests=[];
 const fake={daily(q){return new Promise(resolve=>requests.push({q,resolve}))}};
 try{
  mountNativeReport(host,{scope:{from:"2026-01-01",to:"2026-01-02",channel:"POLL"},lang:"en",dataProvider:fake});
  const nodes=walk(host),token=nodes.find(x=>x.tag==="input"),load=nodes.find(x=>x.textContent==="Load"),body=nodes.find(x=>x.tag==="tbody");
  token.value="first";token.listeners.input();const oldRequest=load.onclick();
  token.value="second";token.listeners.input();const newRequest=load.onclick();
  assert.equal(requests.length,2);assert.equal(requests[0].q.signal.aborted,true);
  const response=id=>({items:[{slot_day:"2026-01-01",product_id:id}],page_revision:"a".repeat(64),window_revision:"c".repeat(64),has_more:false});
  requests[1].resolve(response(2));await newRequest;
  requests[0].resolve(response(1));await oldRequest;
  assert.equal(body.children[0].children[1].textContent,"2");
  assert.equal(load.disabled,false);
 }finally{cancelNativeReport();globalThis.document=old}
});

test("native report refuses overlapping page before DOM insertion and reload starts an independent page",async()=>{
 const old=globalThis.document;globalThis.document={createElement:tag=>new El(tag)};
 const host=new El("host");let duplicate=true;
 const makeRow=id=>({slot_day:"2026-01-01",product_id:id,observations:1,unique_users:1,peak_users:1,generation:1});
 const provider=createDataProvider({request:async url=>{
  const q=new URLSearchParams(url.split("?")[1]),offset=Number(q.get("offset"));
  return {ok:true,json:async()=>({data_mode:"test_database",dimension:"programs",offset,limit:100,has_more:offset===0,
   page_revision:"a".repeat(64),window_revision:"c".repeat(64),
   items:offset===0?Array.from({length:100},(_,i)=>makeRow(i+1)):[makeRow(duplicate?100:105)]})};
 }});
 try{
  mountNativeReport(host,{scope:{from:"2026-01-01",to:"2026-01-02",channel:"POLL"},lang:"en",dataProvider:provider});
  const nodes=walk(host),token=nodes.find(x=>x.tag==="input"),load=nodes.find(x=>x.textContent==="Load"),next=nodes.find(x=>x.textContent==="→"),prev=nodes.find(x=>x.textContent==="←"),body=nodes.find(x=>x.tag==="tbody");
  token.value="fixture";token.listeners.input();await load.onclick();assert.equal(body.children.length,100);
  await next.onclick();assert.equal(body.children.length,0);assert.equal(next.disabled,true);assert.equal(prev.disabled,true);
  assert.ok(nodes.some(x=>x.textContent.includes("Page boundary changed")));
  duplicate=false;await load.onclick();await next.onclick();assert.equal(body.children[0].children[1].textContent,"105");
  await prev.onclick();assert.equal(body.children.length,100);
 }finally{cancelNativeReport();globalThis.document=old}
});
