// Versioned, local-only presentation settings. No observations or authorization.
export const reportViews=Object.freeze(["overview","programs","users","computers","analytics"]);
const baseOrder=["trend","ranking","heat","quality","distribution","table"];
export const reportTypes=Object.freeze({
  trend:Object.freeze(["line","area","column"]),ranking:Object.freeze(["bar","dot"]),
  heat:Object.freeze(["heatmap"]),quality:Object.freeze(["donut","pie"]),
  distribution:Object.freeze(["column","dot"]),sourceQuality:Object.freeze(["table"]),table:Object.freeze(["table"])
});
export function defaultReportPage(view){
  if(!reportViews.includes(view))throw Error("Unknown report page");
  const order=view==="analytics"?[...baseOrder.slice(0,-1),"sourceQuality","table"]:[...baseOrder];
  const widgets=Object.fromEntries(order.map(id=>[id,{type:reportTypes[id][0],visible:true,wide:["heat","table","sourceQuality"].includes(id),color:"#39b7bd",fontSize:12,height:id==="trend"?280:id==="quality"?180:220,xLabel:"",yLabel:"",annotation:""}]));
  return {order,widgets};
}
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const label=(x,max)=>typeof x==="string"&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
export function validateReportPage(page,view){
  const d=defaultReportPage(view),ids=d.order;
  if(!exact(page,["order","widgets"])||!Array.isArray(page.order)||page.order.length!==ids.length||
    new Set(page.order).size!==ids.length||!page.order.every(i=>ids.includes(i))||!exact(page.widgets,ids))throw Error("Invalid report layout");
  for(const id of ids){
    const w=page.widgets[id];
    if(!exact(w,Object.keys(d.widgets[id]))||!reportTypes[id].includes(w.type)||typeof w.visible!=="boolean"||
      (["quality","trend","sourceQuality"].includes(id)&&!w.visible)||typeof w.wide!=="boolean"||
      typeof w.color!=="string"||!/^#[0-9a-f]{6}$/i.test(w.color)||
      !Number.isInteger(w.fontSize)||w.fontSize<10||w.fontSize>24||
      !Number.isInteger(w.height)||w.height<160||w.height>720||w.height%20!==0||
      !label(w.xLabel,80)||!label(w.yLabel,80)||!label(w.annotation,240))throw Error("Invalid report widget: "+id);
  }
  return {order:[...page.order],widgets:Object.fromEntries(ids.map(id=>[id,{...page.widgets[id]}]))};
}
export function defaultReportConfig(){return {schema:1,pages:Object.fromEntries(reportViews.map(v=>[v,defaultReportPage(v)]))}}
export function validateReportConfig(config){
  if(!exact(config,["schema","pages"])||config.schema!==1||!exact(config.pages,reportViews))throw Error("Invalid report settings version");
  return {schema:1,pages:Object.fromEntries(reportViews.map(v=>[v,validateReportPage(config.pages[v],v)]))};
}
export function decodeReportConfig(text){
  if(typeof text!=="string"||text.length>65536)throw Error("Invalid report settings size");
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
