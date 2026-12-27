const MAX_SQL=16000,MAX_TABS=8,MAX_HISTORY=100,MAX_FAVORITES=100;
const cleanSql=value=>{if(typeof value!=="string"||value.length>MAX_SQL)throw Error("Invalid SQL text");return value};
const cleanName=(value,fallback)=>typeof value==="string"&&value.trim()?value.trim().slice(0,80):fallback;
export function emptyQueryLibrary(){return {version:1,tabs:[{id:"tab-1",name:"Запрос 1",sql:"",updatedAt:0}],activeId:"tab-1",history:[],favorites:[]}}
export function normalizeQueryLibrary(value){
 if(!value||value.version!==1||!Array.isArray(value.tabs)||!Array.isArray(value.history)||!Array.isArray(value.favorites))throw Error("Unsupported query library");
 const ids=new Set(),tabs=value.tabs.slice(0,MAX_TABS).map((t,i)=>{if(!t||typeof t.id!=="string"||!t.id||ids.has(t.id))throw Error("Invalid query tab");ids.add(t.id);return {id:t.id,name:cleanName(t.name,"Query "+(i+1)),sql:cleanSql(t.sql),updatedAt:Number.isFinite(t.updatedAt)?Math.max(0,t.updatedAt):0}});
 if(!tabs.length)throw Error("At least one query tab is required");
 const history=value.history.slice(0,MAX_HISTORY).map(h=>({sql:cleanSql(h.sql),at:Number.isFinite(h.at)?h.at:0,durationMs:Number.isFinite(h.durationMs)?Math.max(0,h.durationMs):null,rows:Number.isSafeInteger(h.rows)&&h.rows>=0?h.rows:null,cached:!!h.cached,error:typeof h.error==="string"?h.error.slice(0,500):""}));
 const favorites=value.favorites.slice(0,MAX_FAVORITES).map(f=>({name:cleanName(f.name,"Saved query"),category:cleanName(f.category,"General"),sql:cleanSql(f.sql),updatedAt:Number.isFinite(f.updatedAt)?f.updatedAt:0}));
 return {version:1,tabs,activeId:ids.has(value.activeId)?value.activeId:tabs[0].id,history,favorites};
}
export function updateQueryTab(state,id,patch,now=Date.now()){
 const s=normalizeQueryLibrary(state),i=s.tabs.findIndex(t=>t.id===id);if(i<0)throw Error("Unknown query tab");
 s.tabs[i]={...s.tabs[i],...(patch.name!==undefined?{name:cleanName(patch.name,s.tabs[i].name)}:{}),...(patch.sql!==undefined?{sql:cleanSql(patch.sql)}:{}),updatedAt:now};return s;
}
export function addQueryTab(state,{id,name,sql=""}={}){
 const s=normalizeQueryLibrary(state);if(s.tabs.length>=MAX_TABS)throw Error("Maximum 8 query tabs");
 const tabId=id??"tab-"+(s.tabs.reduce((n,t)=>Math.max(n,Number(t.id.split("-").at(-1))||0),0)+1);
 if(s.tabs.some(t=>t.id===tabId))throw Error("Duplicate query tab");
 s.tabs.push({id:tabId,name:cleanName(name,"Запрос "+(s.tabs.length+1)),sql:cleanSql(sql),updatedAt:Date.now()});s.activeId=tabId;return s;
}
export function closeQueryTab(state,id){
 const s=normalizeQueryLibrary(state);if(s.tabs.length===1)throw Error("At least one query tab must remain");
 s.tabs=s.tabs.filter(t=>t.id!==id);if(s.activeId===id)s.activeId=s.tabs[0].id;return s;
}
export function recordQuery(state,entry){
 const s=normalizeQueryLibrary(state);s.history.unshift({sql:cleanSql(entry.sql),at:Number.isFinite(entry.at)?entry.at:Date.now(),durationMs:Number.isFinite(entry.durationMs)?Math.max(0,entry.durationMs):null,rows:Number.isSafeInteger(entry.rows)&&entry.rows>=0?entry.rows:null,cached:!!entry.cached,error:typeof entry.error==="string"?entry.error.slice(0,500):""});s.history=s.history.slice(0,MAX_HISTORY);return s;
}
export function searchQueryHistory(state,query){
 const q=String(query??"").trim().toLocaleLowerCase();return normalizeQueryLibrary(state).history.filter(h=>!q||h.sql.toLocaleLowerCase().includes(q)||h.error.toLocaleLowerCase().includes(q));
}
export function saveQueryFavorite(state,{name,category,sql}){
 const s=normalizeQueryLibrary(state),entry={name:cleanName(name,"Saved query"),category:cleanName(category,"General"),sql:cleanSql(sql),updatedAt:Date.now()};
 const i=s.favorites.findIndex(f=>f.name===entry.name&&f.category===entry.category);if(i>=0)s.favorites[i]=entry;else s.favorites.unshift(entry);s.favorites=s.favorites.slice(0,MAX_FAVORITES);return s;
}
export function exportQueryLibrary(state){return JSON.stringify(normalizeQueryLibrary(state),null,2)}
export function importQueryLibrary(text){
 if(typeof text!=="string"||text.length>2_000_000)throw Error("Query library file too large");
 return normalizeQueryLibrary(JSON.parse(text));
}
