import {defaultTableColumns,validateTableColumns} from "./report-columns.mjs";
import {defaultReportElements,validateReportElements} from "./report-elements.mjs";
import {defaultExecutiveConfig,validateExecutiveConfig} from "./executive-settings.mjs";
// Versioned, local-only presentation settings. No observations or authorization.
export const reportViews=Object.freeze(["overview","programs","users","computers","analytics"]);
const baseOrder=["trend","ranking","heat","quality","distribution","table"];
export const reportTypes=Object.freeze({
  userPeak:Object.freeze(["heatmap"]),trend:Object.freeze(["line","area","column","multi-line"]),ranking:Object.freeze(["bar","dot"]),
  heat:Object.freeze(["heatmap"]),quality:Object.freeze(["donut","pie"]),
  distribution:Object.freeze(["column","dot"]),sourceQuality:Object.freeze(["table"]),table:Object.freeze(["table"]),gantt:Object.freeze(["gantt"])
});
export const heatMetrics=view=>view==="programs"?["concurrent","sessions","hours","positive"]:["sessions","hours","positive"];
export const trendMetrics=Object.freeze(["mean","known-share","positive-share"]);
export function defaultReportPage(view){
  if(!reportViews.includes(view))throw Error("Unknown report page");
  const order=({
    overview:[...baseOrder],programs:["heat","ranking","trend","table","quality","distribution"],
    users:["userPeak","ranking","table","heat","trend","quality","distribution"],
    computers:["userPeak","heat","ranking","table","trend","distribution","quality"],
    analytics:["quality","distribution","sourceQuality","trend","ranking","heat","table"]
  })[view];
  order.push("gantt");
  const widgets=Object.fromEntries(order.map(id=>[id,{type:reportTypes[id][0],visible:true,wide:["userPeak","heat","table","sourceQuality","gantt"].includes(id),color:"#39b7bd",fontSize:12,height:id==="trend"?280:id==="quality"?180:220,xLabel:"",yLabel:"",annotation:""}]));
  widgets.heat.color="#35aeb8";widgets.heat.textColor="auto";if(widgets.userPeak){widgets.userPeak.textColor="auto";widgets.userPeak.color="#35aeb8"}
  widgets.heat.heightMode="pixels";widgets.heat.visibleRows=12;widgets.heat.metric=view==="programs"?"concurrent":"sessions";widgets.gantt.pageSize=25;widgets.gantt.height=380;widgets.table.pageSize=50;widgets.table.sessionPageSize=50;
  for(const id of order){widgets[id].showValues=id!=="trend";widgets[id].showAxes=true;widgets[id].showGrid=true;widgets[id].showLegend=true}
  widgets.trend.metric=view==="analytics"?"known-share":"mean";
  if(view==="programs")widgets.trend.type="multi-line";
  if(view==="users"){widgets.ranking.type="dot";widgets.trend.type="area"}
  if(view==="computers")widgets.trend.type="column";
  if(view==="analytics")widgets.quality.type="pie";
  const elements=defaultReportElements(),tables={groups:defaultTableColumns("groups"),sessions:defaultTableColumns("sessions")};return view==="analytics"?{order,widgets,elements,tables,executive:defaultExecutiveConfig()}:{order,widgets,elements,tables};
}
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const label=(x,max)=>typeof x==="string"&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
export function validateReportPage(page,view){
  const d=defaultReportPage(view),ids=d.order;
  if(page&&typeof page==="object"&&!Array.isArray(page)){
    page={...page};
    if(view==="analytics"&&!Object.hasOwn(page,"executive"))page.executive=defaultExecutiveConfig();
    if(!Object.hasOwn(page,"elements"))page.elements=defaultReportElements();
    if(!Object.hasOwn(page,"tables"))page.tables={groups:defaultTableColumns("groups"),sessions:defaultTableColumns("sessions")};
    if(Array.isArray(page.order)&&page.widgets&&typeof page.widgets==="object"&&!Object.hasOwn(page.widgets,"gantt")&&!page.order.includes("gantt")&&page.order.length<=ids.length-1){page.order=[...page.order,"gantt"];page.widgets={...page.widgets,gantt:d.widgets.gantt}}
    if((view==="users"||view==="computers")&&Array.isArray(page.order)&&page.widgets&&!Object.hasOwn(page.widgets,"userPeak")&&!page.order.includes("userPeak")){page.order=["userPeak",...page.order];page.widgets={...page.widgets,userPeak:d.widgets.userPeak}}
  }
  if(!exact(page,Object.keys(d))||!Array.isArray(page.order)||page.order.length!==ids.length||
    new Set(page.order).size!==ids.length||!page.order.every(i=>ids.includes(i))||!exact(page.widgets,ids))throw Error("Invalid report layout");
  const widgets={};
  for(const id of ids){
    let w=page.widgets[id];
    // Additive migration for legacy trend settings; all other unknown fields remain prohibited.
    if(id==="trend"&&exact(w,Object.keys(d.widgets[id]).filter(k=>k!=="metric")))w={...w,metric:"mean"};
    if(w&&typeof w==="object"){w={...w};for(const k of ["showValues","showAxes","showGrid","showLegend"])if(!Object.hasOwn(w,k))w[k]=k!=="showValues"||id!=="trend";if(["heat","userPeak"].includes(id)&&!Object.hasOwn(w,"textColor"))w.textColor="auto";if(id==="heat"){if(!Object.hasOwn(w,"heightMode"))w.heightMode="pixels";if(!Object.hasOwn(w,"visibleRows"))w.visibleRows=12}if(id==="heat"&&!Object.hasOwn(w,"metric"))w.metric=d.widgets.heat.metric;if(id==="trend"&&!Object.hasOwn(w,"metric"))w.metric="mean";if(id==="table"){if(!Object.hasOwn(w,"pageSize"))w.pageSize=50;if(!Object.hasOwn(w,"sessionPageSize"))w.sessionPageSize=50}}
    if(!exact(w,Object.keys(d.widgets[id]))||!reportTypes[id].includes(w.type)||typeof w.visible!=="boolean"||
      (["quality","trend","sourceQuality"].includes(id)&&!w.visible)||typeof w.wide!=="boolean"||
      (id==="gantt"&&![10,25,50,100].includes(w.pageSize))||(id==="table"&&(![25,50,100,200].includes(w.pageSize)||![25,50,100,200].includes(w.sessionPageSize)))||typeof w.color!=="string"||!/^#[0-9a-f]{6}$/i.test(w.color)||
      !Number.isInteger(w.fontSize)||w.fontSize<10||w.fontSize>24||
      !Number.isInteger(w.height)||w.height<160||w.height>720||w.height%20!==0||
      ["showValues","showAxes","showGrid","showLegend"].some(k=>typeof w[k]!=="boolean")||(["heat","userPeak"].includes(id)&&!(w.textColor==="auto"||typeof w.textColor==="string"&&/^#[0-9a-f]{6}$/i.test(w.textColor)))||(id==="heat"&&(!heatMetrics(view).includes(w.metric)||!["pixels","rows"].includes(w.heightMode)||!Number.isInteger(w.visibleRows)||w.visibleRows<1||w.visibleRows>200))||!label(w.xLabel,80)||!label(w.yLabel,80)||!label(w.annotation,240)||(id==="trend"&&!trendMetrics.includes(w.metric)))throw Error("Invalid report widget: "+id);
    widgets[id]=Object.fromEntries(Object.keys(d.widgets[id]).map(k=>[k,w[k]]));
  }
  const elements=validateReportElements(page.elements),tables=page.tables;
  if(!exact(tables,["groups","sessions"]))throw Error("Invalid table profiles");
  const validatedTables={groups:validateTableColumns("groups",tables.groups),sessions:validateTableColumns("sessions",tables.sessions)};
  return view==="analytics"?{order:[...page.order],widgets,elements,tables:validatedTables,executive:validateExecutiveConfig(page.executive)}:{order:[...page.order],widgets,elements,tables:validatedTables};
}
export function defaultReportConfig(){return {schema:1,pages:Object.fromEntries(reportViews.map(v=>[v,defaultReportPage(v)]))}}
export function validateReportConfig(config){
  if(!exact(config,["schema","pages"])||config.schema!==1||!exact(config.pages,reportViews))throw Error("Invalid report settings version");
  return {schema:1,pages:Object.fromEntries(reportViews.map(v=>[v,validateReportPage(config.pages[v],v)]))};
}
export const reportProfileMax=256*1024;
export function decodeReportConfig(text){
  if(typeof text!=="string"||text.length>reportProfileMax)throw Error("Invalid report settings size");
  return validateReportConfig(JSON.parse(text));
}
export function updateReportPage(config,view,page){
  const c=validateReportConfig(config);c.pages[view]=validateReportPage(page,view);return c;
}
export function moveReportWidget(page,view,id,offset){
  const p=validateReportPage(page,view),i=p.order.indexOf(id);
  if(i<0||![-1,1].includes(offset))throw Error("Invalid widget move");
  const j=i+offset;if(j>=0&&j<p.order.length)[p.order[i],p.order[j]]=[p.order[j],p.order[i]];
  return p;
}
export function dropReportWidget(page,view,id,target){
  const p=validateReportPage(page,view),i=p.order.indexOf(id),j=p.order.indexOf(target);
  if(i<0||j<0)throw Error("Invalid widget drop");
  if(i!==j){p.order.splice(i,1);p.order.splice(j,0,id)}
  return p;
}

// Fixture-only history envelope. Preserve the former schema-1 layout as version 1.
export const reportHistoryLimit=30;
const reportHistoryMax=1024*1024;
export function initialReportHistory(config=defaultReportConfig()){
  return {schema:2,revisions:[{version:1,config:validateReportConfig(config)}]};
}
export function validateReportHistory(history){
  if(!exact(history,["schema","revisions"])||history.schema!==2||!Array.isArray(history.revisions)||
    history.revisions.length<1||history.revisions.length>reportHistoryLimit)throw Error("Invalid report history");
  const revisions=history.revisions.map((r,i)=>{
    if(!exact(r,["version","config"])||r.version!==i+1)throw Error("Invalid report revision");
    return {version:r.version,config:validateReportConfig(r.config)};
  });
  return {schema:2,revisions};
}
export function decodeReportHistory(text){
  if(typeof text!=="string"||text.length>reportHistoryMax)throw Error("Invalid report history size");
  const raw=JSON.parse(text);
  if(raw?.schema===1)return initialReportHistory(decodeReportConfig(text));
  return validateReportHistory(raw);
}
export function encodeReportHistory(history){
  const text=JSON.stringify(validateReportHistory(history));
  if(text.length>reportHistoryMax)throw Error("Report history size limit");
  return text;
}
export function reportPublished(history){
  return validateReportHistory(history).revisions.at(-1);
}
export function previewReportRevision(history,version){
  const target=validateReportHistory(history).revisions.find(r=>r.version===version);
  if(!target)throw Error("Unknown report revision");
  return target.config;
}
export function publishReportHistory(history,draft,expectedVersion){
  const next=validateReportHistory(history),current=next.revisions.at(-1),config=validateReportConfig(draft);
  if(current.version!==expectedVersion)throw Error("Report revision conflict");
  if(JSON.stringify(config)===JSON.stringify(current.config))return next;
  if(next.revisions.length>=reportHistoryLimit)throw Error("Report history limit reached; export the published profile before any manual reset");
  next.revisions.push({version:current.version+1,config});
  encodeReportHistory(next);
  return next;
}
export function exportReportProfile(history){
  const r=reportPublished(history);
  const text=JSON.stringify({kind:"dashspec-fixture-report-profile",schema:1,sourceVersion:r.version,config:r.config},null,2);
  if(text.length>reportProfileMax)throw Error("Report profile size limit");return text;
}
export function importReportProfile(text){
  if(typeof text!=="string"||text.length>reportProfileMax)throw Error("Invalid report profile size");
  const p=JSON.parse(text);
  if(!exact(p,["kind","schema","sourceVersion","config"])||p.kind!=="dashspec-fixture-report-profile"||p.schema!==1||
    !Number.isSafeInteger(p.sourceVersion)||p.sourceVersion<1)throw Error("Invalid report profile");
  return validateReportConfig(p.config);
}


// Direct layout gestures use the same validated draft as the settings panel.
export function resizeReportWidget(page,view,id,deltaPixels){
  const p=validateReportPage(page,view);
  if(!Object.hasOwn(p.widgets,id)||!p.widgets[id].visible||!Number.isFinite(deltaPixels))throw Error("Invalid widget resize");
  const w=p.widgets[id];if(id==="heat")w.heightMode="pixels";w.height=Math.min(720,Math.max(160,Math.round((w.height+deltaPixels)/20)*20));
  return p;
}
export function moveVisibleReportWidget(page,view,id,step){
  const p=validateReportPage(page,view),visible=p.order.filter(i=>p.widgets[i].visible),i=visible.indexOf(id);
  if(i<0||![-1,1].includes(step))throw Error("Invalid visible widget move");
  return visible[i+step]?dropReportWidget(p,view,id,visible[i+step]):p;
}
export function toggleReportWidgetWidth(page,view,id){
  const p=validateReportPage(page,view);
  if(!Object.hasOwn(p.widgets,id)||!p.widgets[id].visible)throw Error("Invalid widget width");
  p.widgets[id].wide=!p.widgets[id].wide;return p;
}

// Coordinates are derived from canonical order/width (two-column desktop grid), no conflicting duplicate position state.
export function reportGridPositions(page,view){const p=validateReportPage(page,view),out={};let row=1,col=1,position=0;for(const id of p.order){const w=p.widgets[id];if(!w.visible)continue;const span=w.wide?2:1;if(span===2&&col===2){row++;col=1}out[id]={position:++position,row,column:col,span};col+=span;if(col>2){row++;col=1}}return out}
export function setReportPosition(page,view,id,position){const p=validateReportPage(page,view),visible=p.order.filter(k=>p.widgets[k].visible);if(!visible.includes(id)||!Number.isInteger(position)||position<1||position>visible.length)throw Error("Invalid grid position");return dropReportWidget(p,view,id,visible[position-1])}

// Draft-only undo/redo: bounded snapshots, no changes to published history.
export const reportDraftUndoLimit=20;
export function initialReportDraftHistory(config){
 return {past:[],present:validateReportConfig(config),future:[]};
}
export function changeReportDraftHistory(history,config){
 const next=validateReportConfig(config);
 if(JSON.stringify(next)===JSON.stringify(history.present))return history;
 return {past:[...history.past,history.present].slice(-reportDraftUndoLimit),present:next,future:[]};
}
export function undoReportDraft(history){
 if(!history.past.length)return history;
 return {past:history.past.slice(0,-1),present:history.past.at(-1),future:[history.present,...history.future].slice(0,reportDraftUndoLimit)};
}
export function redoReportDraft(history){
 if(!history.future.length)return history;
 return {past:[...history.past,history.present].slice(-reportDraftUndoLimit),present:history.future[0],future:history.future.slice(1)};
}
