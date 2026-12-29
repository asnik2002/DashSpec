// Local fixture report table column profiles. Stable IDs, no SQL or executable expressions.
export const groupColumnIds=Object.freeze(["group","products","users","computers","days","positiveDays","deviceHours","userHours","sessions","knownShare","positiveShare","count","known","unknown","provisional","mean","peak"]);
export const sessionColumnIds=Object.freeze(["product","user","device","start","end","minutes","status"]);
const allowed=new Set(["text","integer","decimal","percent","hours"]);
const raw=ids=>({order:[...ids],items:Object.fromEntries(ids.map(id=>[id,{visible:true,width:140,pinned:id===ids[0],format:["knownShare","positiveShare"].includes(id)?"percent":["deviceHours","userHours"].includes(id)?"hours":"text",highlight:"none"}]))});
export function defaultTableColumns(kind){if(kind==="groups")return raw(groupColumnIds);if(kind==="sessions")return raw(sessionColumnIds);throw Error("Unknown table kind")}
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function validateTableColumns(kind,input){
 const ids=kind==="groups"?groupColumnIds:kind==="sessions"?sessionColumnIds:null;
 if(!ids||!exact(input,["order","items"])||!Array.isArray(input.order)||input.order.length!==ids.length||new Set(input.order).size!==ids.length||input.order.some(id=>!ids.includes(id))||!exact(input.items,ids))throw Error("Invalid table columns");
 for(const id of ids){const v=input.items[id];if(!exact(v,["visible","width","pinned","format","highlight"])||typeof v.visible!=="boolean"||typeof v.pinned!=="boolean"||!Number.isInteger(v.width)||v.width<64||v.width>600||v.width%4!==0||!allowed.has(v.format)||!["none","positive","negative","missing"].includes(v.highlight))throw Error("Invalid column "+id)}
 if(!ids.some(id=>input.items[id].visible)||!input.items[ids[0]].visible)throw Error("Required identity column missing");
 return structuredClone(input);
}
export function updateTableColumn(profile,kind,id,patch){
 const p=validateTableColumns(kind,profile);if(!Object.hasOwn(p.items,id)||!patch||typeof patch!=="object"||Array.isArray(patch)||Object.keys(patch).some(k=>!Object.hasOwn(p.items[id],k)))throw Error("Invalid column edit");
 Object.assign(p.items[id],patch);return validateTableColumns(kind,p);
}
export function moveTableColumn(profile,kind,id,offset){
 const p=validateTableColumns(kind,profile),i=p.order.indexOf(id);
 if(i<0||![-1,1].includes(offset))throw Error("Invalid column move");
 const j=i+offset;if(j>=0&&j<p.order.length)[p.order[i],p.order[j]]=[p.order[j],p.order[i]];
 return p;
}
export function tableColumnValue(value,setting,lang="ru"){
 if(value===null||value===undefined||value==="")return "—";
 if(typeof value==="string"&&setting.format!=="text")return value;
 if(typeof value!=="number"||!Number.isFinite(value))return String(value);
 const locale=lang==="en"?"en-GB":"ru-RU";
 if(setting.format==="integer")return Math.round(value).toLocaleString(locale);
 if(setting.format==="decimal")return value.toLocaleString(locale,{maximumFractionDigits:2});
 if(setting.format==="percent")return value.toLocaleString(locale,{maximumFractionDigits:2})+" %";
 if(setting.format==="hours")return value.toLocaleString(locale,{maximumFractionDigits:2})+" h";
 return value.toLocaleString(locale,{maximumFractionDigits:2});
}
export function tableColumnHighlight(value,setting){
 if(setting.highlight==="missing")return value===null||value===undefined?"missing":"";
 if(typeof value!=="number"||!Number.isFinite(value))return "";
 return setting.highlight==="positive"&&value>0?"positive":setting.highlight==="negative"&&value<0?"negative":"";
}
