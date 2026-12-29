import test from "node:test";
import assert from "node:assert/strict";
import {renderPilotMapping,validatePilotMapping} from "./pilot-mapping.mjs";
const valid=()=>({programs:{database:"ExamplePrograms",schema:"dbo",object:"Programs",columns:{record_id:"Id",event_time:"Time",product:"Product",user:"UserName",device:"Device"}},utilities:{database:"ExampleUtilities",schema:"dbo",object:"Utilities",columns:{record_id:"Id",event_time:"Time",utility:"Utility",user:"UserName",device:"Device"}}});
test("two-source map compatible with preflight shape",()=>{assert.equal(validatePilotMapping(valid()),null);const o=valid();o.utilities.columns.modified_time="Modified";assert.equal(validatePilotMapping(o),null)});
test("reject unknown fields, missing fields, duplicate IDs and unsupported identifiers",()=>{
 for(const mutate of [o=>o.programs.password="secret",o=>delete o.utilities.columns.utility,o=>o.programs.columns.user="id",o=>o.programs.object="dbo.Table",o=>o.utilities.database="exampleprograms",o=>o.programs.columns.token="Token",o=>o.programs.database="bad\nname"]){const o=valid();mutate(o);assert.notEqual(validatePilotMapping(o),null)}
});

test("private incomplete mapping draft survives language rebuild without storage",()=>{
 const prior=globalThis.document;
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.value="";this.textContent=""}
  append(...nodes){this.children.push(...nodes)}
  setAttribute(){}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const host=new Element("div"),first=renderPilotMapping(host,"ru");
  function all(node,tag){return [ ...(node.tag===tag?[node]:[]),...node.children.flatMap(n=>all(n,tag)) ]}
  const textInputs=all(host,"input").filter(n=>n.type==="text");
  textInputs[0].value="ExamplePrograms";
  textInputs[1].value="dbo";
  textInputs[3].value="not yet valid";
  const draft=first.draft();
  assert.equal(draft.programs.database,"ExamplePrograms");
  assert.equal(draft.programs["columns.record_id"],"not yet valid");
  assert.equal(draft.utilities.database,"");
  const second=renderPilotMapping(new Element("div"),"en",()=>{},draft);
  assert.deepEqual(second.draft(),draft);
  draft.programs.database="Changed outside";
  assert.equal(second.draft().programs.database,"ExamplePrograms");
 }finally{globalThis.document=prior}
});
