import assert from "node:assert/strict";
import {describeReportSamples} from "../web/report-model.mjs";
import {virtualReportWindow} from "../web/report-window.mjs";
import {defaultTableColumns,validateTableColumns,updateTableColumn,moveTableColumn,tableColumnValue,tableColumnHighlight} from "../web/report-columns.mjs";
import {defaultReportPage,validateReportPage,defaultReportConfig,validateReportConfig,initialReportHistory,publishReportHistory} from "../web/report-settings.mjs";
let checks=0;function check(f){f();checks++}
for(const kind of ["groups","sessions"]){
 const p=defaultTableColumns(kind);
 check(()=>assert.deepEqual(validateTableColumns(kind,p),p));
 check(()=>assert.equal(updateTableColumn(p,kind,p.order[0],{width:260}).items[p.order[0]].width,260));
 check(()=>assert.equal(moveTableColumn(p,kind,p.order[0],1).order[1],p.order[0]));
 check(()=>assert.throws(()=>updateTableColumn(p,kind,p.order[0],{width:13})));
 check(()=>assert.throws(()=>updateTableColumn(p,kind,p.order[0],{unsafe:"exec()"})));
 check(()=>assert.throws(()=>updateTableColumn(p,kind,p.order[0],{visible:false})));
 check(()=>assert.throws(()=>updateTableColumn(p,kind,p.order[0],{format:"eval"})));
 check(()=>assert.throws(()=>moveTableColumn(p,kind,"unknown",1)));
}
check(()=>assert.equal(tableColumnValue(12.5,{format:"percent"},"en"),"12.5 %"));
check(()=>assert.equal(tableColumnValue(null,{format:"text"}),"—"));
check(()=>assert.equal(tableColumnHighlight(3,{highlight:"positive"}),"positive"));
check(()=>assert.equal(tableColumnHighlight(null,{highlight:"missing"}),"missing"));
const config=defaultReportConfig();
check(()=>assert.deepEqual(validateReportConfig(config),config));
for(const view of ["overview","programs","users","computers","analytics"]){
 const page=defaultReportPage(view);
 check(()=>assert.deepEqual(validateReportPage(page,view),page));
 const legacy=structuredClone(page);delete legacy.tables;
 check(()=>assert.deepEqual(validateReportPage(legacy,view),page));
}
const history=initialReportHistory(),draft=structuredClone(config);
draft.pages.users.tables.groups.items.users.width=240;
check(()=>assert.equal(publishReportHistory(history,draft,1).revisions.at(-1).config.pages.users.tables.groups.items.users.width,240));
// Test runner prints the summary after all window assertions.

check(()=>assert.deepEqual(virtualReportWindow(1000,0,34,340,5),{start:0,end:20,top:0,bottom:33320,total:1000}));
check(()=>{const w=virtualReportWindow(1000,3400,34,340,5);assert.equal(w.end-w.start,20);assert.ok(w.start<=100&&w.end>100);assert.equal(w.top+(w.end-w.start)*34+w.bottom,34000)});
check(()=>assert.deepEqual(virtualReportWindow(0,0,34,340,5),{start:0,end:0,top:0,bottom:0,total:0}));
check(()=>assert.throws(()=>virtualReportWindow(10,-1)));

check(()=>{const v=describeReportSamples([1,2,3,4]);assert.equal(v.mean,2.5);assert.equal(v.p25,1);assert.equal(v.p50,2);assert.equal(v.p75,3);assert.equal(v.p95,4);assert.equal(v.iqr,2);assert.ok(Math.abs(v.sampleStd-Math.sqrt(5/3))<1e-12)});
check(()=>assert.equal(describeReportSamples([]).sampleStd,null));
check(()=>assert.equal(describeReportSamples([5,5,5]).sampleStd,0));
check(()=>assert.throws(()=>describeReportSamples([1,NaN])));
console.log("PASS report columns + viewport: "+checks+" checks");
