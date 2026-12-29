// Incoming offline SQL subset only; not a SQL Server or ACL acceptance test.
import test from "node:test";
import assert from "node:assert/strict";
import {execute,example} from "../web/query-engine.mjs";
import {createSourceFixture} from "../web/source-data.mjs";

test("default all-history query reconciles distinct users against synthetic source",()=>{
 const source=createSourceFixture(), counts=new Map();
 for(const r of source.processes){
  if(!counts.has(r.product))counts.set(r.product,new Set());
  if(r.user!=null)counts.get(r.product).add(r.user);
 }
 const result=execute(example,source);
 assert.deepEqual(result.headers,["product","users"]);
 assert.equal(result.total,counts.size);
 assert.equal(result.rows.length,counts.size);
 for(const [product,n] of result.rows)assert.equal(n,counts.get(product).size);
 assert.ok(result.rows.every((r,i)=>i===0||result.rows[i-1][1]>=r[1]));
});

test("offline SQL subset rejects writes, stacked queries, invalid fields and excessive result limit",()=>{
 const source={processes:[],products:[],utilities:[]};
 for(const q of [
  "DELETE FROM software_usage",
  "SELECT product FROM software_usage; DROP TABLE software",
  "SELECT unknown FROM software_usage",
  "SELECT product FROM software_usage LIMIT 10001",
 ]) assert.throws(()=>execute(q,source));
});
