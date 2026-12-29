// Local presentation only. IDs bind to fixed metrics, never user formulas.
export const executiveIds=Object.freeze(Array.from({length:24},(_,i)=>"kpi-"+(i+1)));
export const executiveLabels=Object.freeze([
 ["Продуктов в портфеле / версий","Portfolio products / versions"],["Уникальные пользователи","Unique users"],["Уникальные компьютеры","Unique computers"],["Часы использования ПО (оценка)","Estimated software hours"],
 ["Среднее число ПО одновременно у пользователя","Mean concurrent software per user"],["Макс. пользователей в день","Max users per day"],["Макс. компьютеров в день","Max computers per day"],["Макс. часов ПО в день (оценка)","Max daily software hours (est.)"],
 ["Среднее число ПО одновременно на компьютере","Mean concurrent software per computer"],["Мин. пользователей в рабочий день","Min users on observed weekdays"],["Мин. компьютеров в рабочий день","Min computers on observed weekdays"],["Мин. часов ПО в рабочий день","Min software hours on observed weekdays"],
 ["Продуктов без единого запуска","Products never launched"],["Пользователей без ПО более 80% дней","Users inactive >80% of days"],["Макс. компьютеров CAD в день","Max CAD computers per day"],["CAD: часы / средние на ПК-день","CAD: hours / mean per computer-day"],
 ["Макс. разных ПО одновременно","Max concurrent distinct software"],["Макс. пользователей одновременно","Max observed concurrent users"],["Макс. компьютеров SPI в день","Max SPI computers per day"],["SPI: часы / средние на ПК-день","SPI: hours / mean per computer-day"],
 ["Макс. разных ПО у одного пользователя одновременно","Max concurrent software per user"],["Пользователей, использующих ПО каждый день","Users using software every day"],["Макс. компьютеров P&ID в день","Max P&ID computers per day"],["P&ID: часы / средние на ПК-день","P&ID: hours / mean per computer-day"]
].map(a=>Object.freeze(a)));
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const caption=x=>typeof x==="string"&&x.length<=100&&!/[\u0000-\u001f\u007f]/.test(x);
export function defaultExecutiveConfig(){return {columns:4,order:[...executiveIds],cards:Object.fromEntries(executiveIds.map(id=>[id,{visible:true,titleRu:"",titleEn:"",color:"",fontSize:24}]))}}
export function validateExecutiveConfig(c){
 if(!exact(c,["columns","order","cards"])||![2,3,4,6].includes(c.columns)||!Array.isArray(c.order)||c.order.length!==24||new Set(c.order).size!==24||!c.order.every(id=>executiveIds.includes(id))||!exact(c.cards,executiveIds))throw Error("Invalid executive layout");
 const cards={};for(const id of executiveIds){const w=c.cards[id];if(!exact(w,["visible","titleRu","titleEn","color","fontSize"])||typeof w.visible!=="boolean"||!caption(w.titleRu)||!caption(w.titleEn)||typeof w.color!=="string"||(w.color!==""&&!/^#[0-9a-f]{6}$/i.test(w.color))||!Number.isInteger(w.fontSize)||w.fontSize<14||w.fontSize>36)throw Error("Invalid executive KPI: "+id);cards[id]={visible:w.visible,titleRu:w.titleRu,titleEn:w.titleEn,color:w.color,fontSize:w.fontSize}}
 if(!Object.values(cards).some(w=>w.visible))throw Error("At least one executive KPI must remain visible");
 return {columns:c.columns,order:[...c.order],cards};
}
export function moveExecutiveCard(config,id,offset){const c=validateExecutiveConfig(config),i=c.order.indexOf(id);if(i<0||![-1,1].includes(offset))throw Error("Invalid KPI move");const j=i+offset;if(j>=0&&j<c.order.length)[c.order[i],c.order[j]]=[c.order[j],c.order[i]];return c}
export function executivePresentation(config,values,lang){const c=validateExecutiveConfig(config);if(!Array.isArray(values)||values.length!==24)throw Error("Invalid KPI values");return c.order.filter(id=>c.cards[id].visible).map(id=>{const i=executiveIds.indexOf(id),w=c.cards[id],label=executiveLabels[i][lang==="en"?1:0];return {id,index:i,label,title:(lang==="en"?w.titleEn:w.titleRu)||label,value:values[i],color:w.color,fontSize:w.fontSize}})}
