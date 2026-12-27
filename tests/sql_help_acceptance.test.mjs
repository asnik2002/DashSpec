import test from "node:test";
import assert from "node:assert/strict";
import {sqlHelpPages,sqlHelpGroup,isSqlHelpExample} from "../web/help-sql.mjs";
import {execute} from "../web/query-engine.mjs";
const queries=lang=>sqlHelpPages(lang).filter(([,sql])=>isSqlHelpExample(sql));
test("RU/EN SQL examples have identical queries and grouping",()=>{
 const ru=queries("ru"),en=queries("en");
 assert.ok(ru.length>=51);
 assert.deepEqual(ru.map(x=>x[1]),en.map(x=>x[1]));
 for(const [,sql] of ru)assert.ok(sqlHelpGroup(sql)>=1&&sqlHelpGroup(sql)<=5);
});
const source={products:[{product:"AutoCAD",productId:1,vendor:"Autodesk",purchased:10,group:"CAD",version:"2025"},{product:"NX",productId:2,vendor:"Siemens",purchased:5,group:"CAD",version:"2025"}],processes:[{product:"AutoCAD",user_id:1,device:"PC1",date:"2026-01-01",time:"10:00",group:"CAD",version:"2025"}],utilities:[{product:"AutoCAD",user:"u1",device:"PC1",date:"2026-01-01",time:"10:00",utility:"Tool",project:"P1"}]};
for(const [i,[title,sql]] of queries("en").entries())test("SQL help example "+(i+1)+" "+title,()=>{
 const result=execute(sql,source);
 assert.ok(Array.isArray(result.headers));
 assert.ok(Array.isArray(result.rows));
 assert.ok(result.rows.every(row=>row.length===result.headers.length));
});
test("known fixture result",()=>assert.deepEqual(execute("SELECT product FROM software ORDER BY product;",source).rows,[["AutoCAD"],["NX"]]));

test("SQL guidance remains prose, not executable examples",()=>{
 for(const lang of ["ru","en"]){
  const pages=sqlHelpPages(lang);const guidance=pages.find(([title])=>title.includes(lang==="en"?"Selections and filters":"Выборки и фильтры"));
  assert.ok(guidance);assert.equal(isSqlHelpExample(guidance[1]),false);
  assert.equal(pages.filter(([title])=>title.includes(lang==="en"?"SQL console — SQL console":"Консоль SQL-запросов — Консоль SQL-запросов")).length,0);
 }
});
