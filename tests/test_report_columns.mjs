import assert from "node:assert/strict";
import {describeReportSamples} from "../web/report-model.mjs";
import {virtualReportWindow,pageReportRows} from "../web/report-window.mjs";
import {defaultTableColumns,validateTableColumns,updateTableColumn,moveTableColumn,tableColumnValue,tableColumnHighlight} from "../web/report-columns.mjs";
import {defaultReportPage,validateReportPage,defaultReportConfig,validateReportConfig,initialReportHistory,publishReportHistory} from "../web/report-settings.mjs";
import {defaultReportElements,validateReportElements,reportKpiPresentation} from "../web/report-elements.mjs";
import {exportReportProfile,importReportProfile,encodeReportHistory,decodeReportHistory,previewReportRevision,reportViews} from "../web/report-settings.mjs";
import {initialReportDraftHistory,changeReportDraftHistory,undoReportDraft,redoReportDraft,reportDraftUndoLimit} from "../web/report-settings.mjs";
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
 check(()=>assert.throws(()=>moveTableColumn(p,kind,"__nonexistent_column__",1)));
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
// T35: out-of-range pages must not re-evaluate the filter.
for(const n of [0,1,24,25,26,49,50,51,1000]){
 const rows=Array.from({length:n},(_,i)=>i);
 for(const page of [0,1,99,Number.MAX_SAFE_INTEGER]){
  check(()=>{let calls=0;const expected=rows.filter(x=>x%2===0),pages=Math.max(1,Math.ceil(expected.length/25)),index=Math.min(page,pages-1);
   const actual=pageReportRows(rows,{page,size:25,match:x=>{calls++;return x%2===0}});
   assert.deepEqual(actual,{rows:expected.slice(index*25,(index+1)*25),total:expected.length,index,pages,sourceTotal:n});assert.equal(calls,n);
  });
 }
}
// T14: legacy KPI profiles, strict bounds and presentation binding.
const elements=defaultReportElements();
check(()=>{const legacy=structuredClone(elements);for(const k of Object.values(legacy.kpis)){delete k.span;delete k.minHeight;delete k.labelSize}assert.deepEqual(validateReportElements(legacy),elements)});
for(const [key,valid,invalid] of [["span",[1,7],[0,8,1.5,null]],["minHeight",[0,320],[-1,321,1.5,null]],["labelSize",[10,24],[9,25,1.5,null]]]){
 for(const value of valid)check(()=>{const p=structuredClone(elements);p.kpis.primary1[key]=value;assert.equal(validateReportElements(p).kpis.primary1[key],value)});
 for(const value of invalid)check(()=>{const p=structuredClone(elements);p.kpis.primary1[key]=value;assert.throws(()=>validateReportElements(p))});
}
check(()=>{const p=structuredClone(elements);Object.assign(p.kpis.primary1,{span:3,minHeight:120,labelSize:18});const result=reportKpiPresentation(p,Array.from({length:6},(_,i)=>["Metric "+i,i]),false,"en");assert.equal(result[0].span,3);assert.equal(result[0].minHeight,120);assert.equal(result[0].labelSize,18);assert.equal(result[0].value,0)});
check(()=>{const p=structuredClone(elements);p.kpis.received.visible=false;assert.throws(()=>validateReportElements(p))});
// T14: button profile migration and safety.
check(()=>{const legacy=structuredClone(elements);for(const z of Object.values(legacy.zoom)){delete z.titleRu;delete z.titleEn;delete z.fontSize;delete z.color;delete z.minWidth}assert.deepEqual(validateReportElements(legacy),elements)});
for(const value of [10,24])check(()=>{const p=structuredClone(elements);p.zoom.in.fontSize=value;assert.equal(validateReportElements(p).zoom.in.fontSize,value)});
for(const value of [9,25,14.5,null,"14"])check(()=>{const p=structuredClone(elements);p.zoom.in.fontSize=value;assert.throws(()=>validateReportElements(p))});
for(const key of ["titleRu","titleEn"]){
 check(()=>{const p=structuredClone(elements);p.zoom.out[key]="Custom";assert.equal(validateReportElements(p).zoom.out[key],"Custom")});
 for(const value of ["x".repeat(81),"bad\nlabel",null])check(()=>{const p=structuredClone(elements);p.zoom.out[key]=value;assert.throws(()=>validateReportElements(p))});
}
check(()=>{const p=structuredClone(elements);p.zoom.reset.visible=false;assert.throws(()=>validateReportElements(p))});
for(const value of ["","#abcdef","#ABCDEF"])check(()=>{const p=structuredClone(elements);p.zoom.in.color=value;assert.equal(validateReportElements(p).zoom.in.color,value)});
for(const value of ["red","#abc","url(x)",null])check(()=>{const p=structuredClone(elements);p.zoom.in.color=value;assert.throws(()=>validateReportElements(p))});
for(const value of [0,320])check(()=>{const p=structuredClone(elements);p.zoom.in.minWidth=value;assert.equal(validateReportElements(p).zoom.in.minWidth,value)});
for(const value of [-1,321,1.5,null])check(()=>{const p=structuredClone(elements);p.zoom.in.minWidth=value;assert.throws(()=>validateReportElements(p))});
// T14: expanded profile round trip across all report views.
const roundTripConfig=defaultReportConfig(),roundTripHistory=initialReportHistory(roundTripConfig);
check(()=>assert.deepEqual(importReportProfile(exportReportProfile(roundTripHistory)),roundTripConfig));
for(const view of reportViews){
 const draft=structuredClone(roundTripConfig);draft.pages[view].elements.kpis.primary1.span=3;draft.pages[view].elements.zoom.in.color="#abcdef";draft.pages[view].elements.zoom.in.minWidth=100;
 const published=publishReportHistory(roundTripHistory,draft,1);
 check(()=>assert.equal(published.revisions.length,2));
 check(()=>assert.deepEqual(importReportProfile(exportReportProfile(published)),draft));
 check(()=>assert.deepEqual(decodeReportHistory(encodeReportHistory(published)),published));
 check(()=>assert.deepEqual(previewReportRevision(published,1),roundTripConfig));
}
// T14: draft-only undo/redo.
const undoBase=defaultReportConfig(),undoStart=initialReportDraftHistory(undoBase);
check(()=>assert.equal(undoReportDraft(undoStart),undoStart));
check(()=>assert.equal(redoReportDraft(undoStart),undoStart));
check(()=>assert.equal(changeReportDraftHistory(undoStart,undoBase),undoStart));
const undoEdit=structuredClone(undoBase);undoEdit.pages.overview.elements.kpis.primary1.span=3;
const undoChanged=changeReportDraftHistory(undoStart,undoEdit),undoBack=undoReportDraft(undoChanged);
check(()=>assert.equal(undoChanged.past.length,1));
check(()=>assert.deepEqual(undoChanged.present,undoEdit));
check(()=>assert.deepEqual(undoBack.present,undoBase));
check(()=>assert.equal(undoBack.future.length,1));
check(()=>assert.deepEqual(redoReportDraft(undoBack).present,undoEdit));
const undoBranch=structuredClone(undoBase);undoBranch.pages.overview.elements.kpis.primary1.span=4;
check(()=>assert.equal(changeReportDraftHistory(undoBack,undoBranch).future.length,0));
let undoBounded=undoStart;for(let i=0;i<25;i++){const d=structuredClone(undoBase);d.pages.overview.elements.kpis.primary1.titleRu=String(i);undoBounded=changeReportDraftHistory(undoBounded,d)}
check(()=>assert.equal(undoBounded.past.length,reportDraftUndoLimit));
for(let i=0;i<reportDraftUndoLimit;i++)undoBounded=undoReportDraft(undoBounded);
check(()=>assert.equal(undoBounded.past.length,0));
check(()=>assert.equal(undoBounded.future.length,reportDraftUndoLimit));
check(()=>assert.equal(undoBounded.present.pages.overview.elements.kpis.primary1.titleRu,"4"));
console.log("PASS report columns + viewport: "+checks+" checks");
