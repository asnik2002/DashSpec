import test from "node:test";
import assert from "node:assert/strict";
import {validatePilotMapping} from "./pilot-mapping.mjs";
const valid=()=>({programs:{database:"ExamplePrograms",schema:"dbo",object:"Programs",columns:{record_id:"Id",event_time:"Time",product:"Product",user:"UserName",device:"Device"}},utilities:{database:"ExampleUtilities",schema:"dbo",object:"Utilities",columns:{record_id:"Id",event_time:"Time",utility:"Utility",user:"UserName",device:"Device"}}});
test("two-source map compatible with preflight shape",()=>{assert.equal(validatePilotMapping(valid()),null);const o=valid();o.utilities.columns.modified_time="Modified";assert.equal(validatePilotMapping(o),null)});
test("reject unknown fields, missing fields, duplicate IDs and unsupported identifiers",()=>{
 for(const mutate of [o=>o.programs.password="secret",o=>delete o.utilities.columns.utility,o=>o.programs.columns.user="id",o=>o.programs.object="dbo.Table",o=>o.utilities.database="exampleprograms",o=>o.programs.columns.token="Token",o=>o.programs.database="bad\nname"]){const o=valid();mutate(o);assert.notEqual(validatePilotMapping(o),null)}
});
