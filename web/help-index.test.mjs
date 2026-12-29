import test from "node:test";
import assert from "node:assert/strict";
import {buildHelpIndex} from "./help-index.mjs";
import {databaseHelp,databaseTopicTitle} from "./help-database.mjs";
import {detailedHelp} from "./help-content.mjs";
import {sqlHelpPages} from "./help-sql.mjs";
import {tableHelpPages} from "./help-training.mjs";

for(const lang of ["ru","en"]){
 const pages=[...databaseHelp(lang),...detailedHelp[lang],...sqlHelpPages(lang).slice(0,1),...tableHelpPages(lang)];
 test(lang+" subject index uses single words, stable alphabetic order, valid links",()=>{
  const index=buildHelpIndex(pages,lang);
  assert.ok(index.length>=60);
  const terms=index.map(x=>x.term);
  assert.equal(new Set(terms).size,terms.length);
  assert.ok(terms.every(x=>/^[\p{L}\p{N}]+$/u.test(x)));
  assert.deepEqual(terms,[...terms].sort(new Intl.Collator(lang,{sensitivity:"base"}).compare));
  for(const entry of index){
   assert.ok(entry.targets.length);
   assert.equal(new Set(entry.targets).size,entry.targets.length);
   for(const i of entry.targets)assert.ok(pages[i]?.[0]);
  }
 });
 test(lang+" term search and multi-article database mapping",()=>{
  const items=buildHelpIndex(pages,lang,"odbc");
  assert.deepEqual(items.map(x=>x.term),["ODBC"]);
  assert.ok(items[0].targets.map(i=>pages[i][0]).includes(databaseTopicTitle("odbc",lang)));
  assert.ok(items[0].targets.length>=3);
  assert.deepEqual(buildHelpIndex(pages,lang,"forbidden_unknown_term"),[]);
  const sql=buildHelpIndex(pages,lang,"JOIN")[0];
  assert.equal(sql.targets.length,1);
  assert.equal(pages[sql.targets[0]][0],sqlHelpPages(lang)[0][0]);
 });
 test(lang+" database guide gives offline, approved and mapping steps separately",()=>{
  const topics=databaseHelp(lang),bodies=new Map(topics);
  assert.equal(topics.length,10);
  const local=bodies.get(databaseTopicTitle("local",lang));
  assert.ok(local.includes("--local-only"));assert.ok(!local.includes("--approved"));
  const remote=bodies.get(databaseTopicTitle("metadata",lang));
  for(const cmd of ["--source programs","--source utilities","--approved","--metadata-out"])assert.ok(remote.includes(cmd));
  const odbc=bodies.get(databaseTopicTitle("odbc",lang));
  for(const value of ["DASHSPEC_PROGRAMS_ODBC","DASHSPEC_UTILITIES_ODBC","Encrypt=yes","TrustServerCertificate=no"])assert.ok(odbc.includes(value));
  assert.ok(bodies.get(databaseTopicTitle("profile",lang)).includes("--expected-revision"));
  assert.ok(bodies.get(databaseTopicTitle("preflight",lang)).includes("TOP (0)"));
 });
}

test("index and full-text results use separate paths, export has article anchors",async()=>{
 const {readFile}=await import("node:fs/promises");
 const app=await readFile(new URL("./app.mjs",import.meta.url),"utf8");
 assert.ok(app.includes('helpMode==="index"?buildHelpIndex(all,lang,q):[]'));
 assert.ok(app.includes('q?[[L("Результаты поиска","Search results"),'));
 assert.ok(app.includes('el("button",entry.term)'));
 assert.ok(app.includes('el("button",all[i][0])'));
 assert.ok(app.includes('id="help-topic-${i}-${j}"'));
 assert.ok(app.includes('href="#help-topic-${i}-0"'));
 assert.ok(app.includes('...dbPages'));
});
test("compact footer keeps the production disconnect warning and maturity tooltip",async()=>{
 const {readFile}=await import("node:fs/promises");
 const html=await readFile(new URL("./index.html",import.meta.url),"utf8");
 const app=await readFile(new URL("./app.mjs",import.meta.url),"utf8");
 assert.ok(html.includes('id="reportSourceNotice">синтетические данные</strong>'));
 assert.ok(html.includes('data-i="dbProductionOff">Промышленная БД не подключена'));
 assert.ok(app.includes('snapshot:"день примера"'));
 assert.ok(app.includes('$("maturity").title=tr("provisional")'));
 assert.ok(app.includes('test?label:(lang==="en"?"synthetic data":"синтетические данные")'));
 const start=html.indexOf('<span id="footerSourceLine">');
 assert.ok(start>=0);
 const end=html.indexOf('</span></div>',start);
 const line=html.slice(start,end).replace(/<[^>]*>/g,"");
 assert.equal(line,"синтетические данные день примера: 2026-12-26 · Промышленная БД не подключена");
 assert.ok(app.includes('data.business_day)+" · ";$("maturity").title=tr("provisional")'));

});
