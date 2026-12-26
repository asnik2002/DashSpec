import assert from "node:assert/strict";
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
console.log("PASS report column profiles: "+checks+" checks");
