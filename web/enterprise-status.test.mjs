import test from "node:test";
import assert from "node:assert/strict";
test("API status renders only allowlisted local profile status and never claims SQL access", async()=>{
 const oldDocument=globalThis.document,oldFetch=globalThis.fetch;
 let click,payload;
 const nodes=Object.fromEntries(["enterpriseConnection","enterpriseCheck","enterpriseSettingsStatus","savedProfileStatus"].map(id=>[id,{textContent:"",disabled:false,addEventListener:(_,fn)=>{click=fn}}]));
 globalThis.document={documentElement:{lang:"en"},getElementById:id=>nodes[id]};
 globalThis.fetch=async url=>{assert.equal(url,"/api/v1/enterprise/health");return {ok:true,json:async()=>payload}};
 try{
  await import("./enterprise-status.mjs");
  const base={production_enabled:false,sql_server:"not_connected",sources:"not_verified"};
  payload={...base,local_mapping:{status:"PASS",revision:3,sources:{programs:{mapping_configured:true,odbc_configured:true},utilities:{mapping_configured:true,odbc_configured:false}},private:"secret"}};
  await click();
  assert.match(nodes.savedProfileStatus.textContent,/Mapping saved, revision 3/);
  assert.match(nodes.savedProfileStatus.textContent,/Utilities: ODBC not configured/);
  assert.match(nodes.savedProfileStatus.textContent,/SQL access not verified/);
  assert.doesNotMatch(nodes.savedProfileStatus.textContent,/secret/);
  assert.match(nodes.enterpriseConnection.textContent,/not connected/);
  payload={...base,local_mapping:{...payload.local_mapping,revision:"secret"}};
  await click();assert.equal(nodes.savedProfileStatus.textContent,"Saved profile status unavailable.");
  payload={...base,production_enabled:true};
  await click();assert.equal(nodes.enterpriseConnection.textContent,"API: unavailable");
 }finally{globalThis.document=oldDocument;globalThis.fetch=oldFetch}
});
