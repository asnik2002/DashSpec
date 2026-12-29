// Report element profiles: stable presentation IDs, no data or executable expressions.
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=x=>typeof x==="string"&&x.length<=80&&!/[\u0000-\u001f\u007f]/.test(x);
export const kpiIds=Object.freeze(["primary1","primary2","primary3","primary4","deviceHours","userHours","sessions","received","provisional"]);
export const zoomIds=Object.freeze(["in","out","reset"]);
const mandatory=["received","provisional"];
export const kpiCaptions=Object.freeze({
 primary1:["Основной показатель 1","Primary metric 1"],primary2:["Основной показатель 2","Primary metric 2"],primary3:["Основной показатель 3 (не POLL)","Primary metric 3 (non-POLL)"],primary4:["Основной показатель 4 (не POLL)","Primary metric 4 (non-POLL)"],deviceHours:["ПО × ПК, расч. ч","Software-device hours"],userHours:["Пользователи без наложений, ч","User hours without overlap"],sessions:["Расчётные сеансы","Estimated sessions"],received:["Получено наблюдений","Received observations"],provisional:["Предварительные","Provisional"]
});
export function defaultReportElements(){
 return {columns:7,kpiOrder:[...kpiIds],kpis:Object.fromEntries(kpiIds.map(id=>[id,{visible:true,titleRu:"",titleEn:"",color:"#39b7bd",fontSize:24,span:1,minHeight:0,labelSize:14}])),zoomOrder:[...zoomIds],zoom:Object.fromEntries(zoomIds.map(id=>[id,{visible:true,titleRu:"",titleEn:"",fontSize:14,color:"",minWidth:0}]))};
}
const order=(a,ids)=>Array.isArray(a)&&a.length===ids.length&&new Set(a).size===ids.length&&a.every(x=>ids.includes(x));
export function validateReportElements(c){
 if(!exact(c,["columns","kpiOrder","kpis","zoomOrder","zoom"])||![2,3,4,5,6,7].includes(c.columns)||!order(c.kpiOrder,kpiIds)||!order(c.zoomOrder,zoomIds)||!exact(c.kpis,kpiIds)||!exact(c.zoom,zoomIds))throw Error("Invalid report elements");
 for(const id of kpiIds){const v=c.kpis[id];if(!v||!exact(v,["visible","titleRu","titleEn","color","fontSize",...["span","minHeight","labelSize"].filter(k=>Object.hasOwn(v,k))])||Object.hasOwn(v,"minHeight")&&(!Number.isInteger(v.minHeight)||v.minHeight<0||v.minHeight>320)||Object.hasOwn(v,"labelSize")&&(!Number.isInteger(v.labelSize)||v.labelSize<10||v.labelSize>24)||Object.hasOwn(v,"span")&&(!Number.isInteger(v.span)||v.span<1||v.span>7)||typeof v.visible!=="boolean"||mandatory.includes(id)&&!v.visible||!text(v.titleRu)||!text(v.titleEn)||!/^#[0-9a-f]{6}$/i.test(v.color)||!Number.isInteger(v.fontSize)||v.fontSize<14||v.fontSize>36)throw Error("Invalid KPI "+id)}
 for(const id of zoomIds){const v=c.zoom[id];if(!v||!exact(v,["visible",...["titleRu","titleEn","fontSize","color","minWidth"].filter(k=>Object.hasOwn(v,k))])||typeof v.visible!=="boolean"||id==="reset"&&!v.visible||Object.hasOwn(v,"titleRu")&&!text(v.titleRu)||Object.hasOwn(v,"titleEn")&&!text(v.titleEn)||Object.hasOwn(v,"fontSize")&&(!Number.isInteger(v.fontSize)||v.fontSize<10||v.fontSize>24))throw Error("Invalid zoom button "+id);if(Object.hasOwn(v,"color")&&(typeof v.color!=="string"||v.color!==""&&!/^#[0-9a-f]{6}$/i.test(v.color))||Object.hasOwn(v,"minWidth")&&(!Number.isInteger(v.minWidth)||v.minWidth<0||v.minWidth>320))throw Error("Invalid zoom appearance "+id)}
 const next=structuredClone(c);for(const id of kpiIds){next.kpis[id].span??=1;next.kpis[id].minHeight??=0;next.kpis[id].labelSize??=14;}for(const id of zoomIds){next.zoom[id].titleRu??="";next.zoom[id].titleEn??="";next.zoom[id].fontSize??=14;next.zoom[id].color??="";next.zoom[id].minWidth??=0;}return next;
}
export function reorderReportElement(c,kind,from,to){
 const next=validateReportElements(c),key=kind==="kpi"?"kpiOrder":kind==="zoom"?"zoomOrder":null;if(!key||!next[key].includes(from)||!next[key].includes(to))throw Error("Invalid element reorder");
 const a=next[key].indexOf(from),b=next[key].indexOf(to);next[key].splice(a,1);next[key].splice(b,0,from);return next;
}
export function reportKpiPresentation(c,pairs,poll,lang){
 const v=validateReportElements(c),ids=poll?["primary1","primary2","deviceHours","userHours","sessions","received","provisional"]:["primary1","primary2","primary3","primary4","received","provisional"];
 if(!Array.isArray(pairs)||pairs.length!==ids.length)throw Error("Invalid KPI bindings");
 const values=new Map(ids.map((id,i)=>[id,pairs[i]]));
 return v.kpiOrder.filter(id=>values.has(id)&&v.kpis[id].visible).map(id=>{const [label,value]=values.get(id),style=v.kpis[id];return {id,label,value,title:(lang==="en"?style.titleEn:style.titleRu)||label,...style}})
}
