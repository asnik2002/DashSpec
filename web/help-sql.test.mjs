import test from "node:test";
import assert from "node:assert/strict";
import {sqlHelpPages,sqlExamples} from "./help-sql.mjs";
import {execute} from "./query-engine.mjs";
import {createSourceFixture} from "./source-data.mjs";

test("SQL help headings and all ten examples are localized and unique",()=>{
 const ru=sqlHelpPages("ru"),en=sqlHelpPages("en");
 assert.match(ru[0][0],/^Консоль SQL/);assert.match(en[0][0],/^SQL console/);
 assert.equal(sqlExamples.length,10);
 assert.equal(ru.length,en.length);
 assert.ok(ru.some(p=>p[0].includes("Подзапросы")&&p[1].includes("коррелированные")));
 assert.ok(en.some(p=>p[0].includes("Subqueries")&&p[1].includes("correlated subqueries")));
 for(const pages of [ru,en]){
  assert.ok(pages.length>=21);
  assert.equal(new Set(pages.map(p=>p[0])).size,pages.length);
  for(const [,,query] of sqlExamples)assert.ok(pages.some(p=>p[1].includes(query)));
 }
});

test("All help SQL examples execute in the offline subset against the actual fixture",()=>{
 const source=createSourceFixture();
 const expected=[
  [["product","productId","vendor","purchased","group","version"],source.products.length,20],
  [["product","vendor","purchased"],source.products.filter(r=>r.purchased>0).length,50],
  [["product","users"],new Set(source.processes.map(r=>r.product)).size,20],
  [["product","devices"],new Set(source.processes.map(r=>r.product)).size,20],
  [["product","version","observations"],new Set(source.processes.map(r=>JSON.stringify([r.product,r.version]))).size,50],
  [["vendor","seats","average_seats","max_seats"],new Set(source.products.map(r=>r.vendor)).size,1000],
  [["date","observations"],new Set(source.processes.map(r=>r.date)).size,30],
  [["project","launches"],new Set(source.utilities.map(r=>r.project)).size,30],
  [["utility","users"],new Set(source.utilities.map(r=>r.utility)).size,30],
  [["project","product","launches"],new Set(source.utilities.map(r=>JSON.stringify([r.project,r.product]))).size,50]
 ];
 for(const [i,[,,query]] of sqlExamples.entries()){
  const result=execute(query,source),[headers,total,limit]=expected[i];
  assert.deepEqual(result.headers,headers,query);
  assert.equal(result.total,total,query);
  assert.equal(result.rows.length,Math.min(total,limit),query);
  assert.ok(result.rows.every(r=>r.length===headers.length),query);
 }
});
