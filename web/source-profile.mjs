// Read-only fixture table preferences and CSV. No production authorization or storage.
import {dataTables,selectSourceRows,sortedSourceRows} from "./source-data.mjs";
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function defaultSourceProfile(key){
 if(!Object.hasOwn(dataTables,key))throw Error("Unknown table");
 const keys=dataTables[key].columns.map(c=>c.key);return {visible:keys,size:50,query:{},sort:{key:keys[0],direction:keys[0]==="time"?-1:1}};
}
export function validateSourceProfile(key,p){
 const allowed=defaultSourceProfile(key).visible;
 if(!exact(p,["visible","size","query","sort"])||!Array.isArray(p.visible)||!p.visible.length||new Set(p.visible).size!==p.visible.length||!p.visible.every(k=>allowed.includes(k))||![25,50,100,200].includes(p.size)||!exact(p.sort,["key","direction"])||!p.visible.includes(p.sort.key)||![-1,1].includes(p.sort.direction)||!p.query||typeof p.query!=="object"||Array.isArray(p.query)||Object.entries(p.query).some(([k,v])=>!p.visible.includes(k)||typeof v!=="string"||v.length>200||/[\u0000-\u001f\u007f]/.test(v)))throw Error("Invalid source table preferences");
 return {visible:[...p.visible],size:p.size,query:Object.fromEntries(p.visible.filter(k=>Object.hasOwn(p.query,k)).map(k=>[k,p.query[k]])),sort:{key:p.sort.key,direction:p.sort.direction}};
}
export function encodeSourceProfile(key,p){return JSON.stringify({kind:"dashspec-fixture-source-profile",schema:1,table:key,preferences:validateSourceProfile(key,p)})}
export function decodeSourceProfile(key,raw){if(typeof raw!=="string"||raw.length>16384)throw Error("Invalid source profile size");const p=JSON.parse(raw);if(!exact(p,["kind","schema","table","preferences"])||p.kind!=="dashspec-fixture-source-profile"||p.schema!==1||p.table!==key)throw Error("Invalid source profile");return validateSourceProfile(key,p.preferences)}
const quote=v=>{if(v==null)return '""';let s=String(v);if(typeof v==="string"&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
export function exportSourceCsv(source,report,key,filters,local,profile){
 const p=validateSourceProfile(key,profile),def=dataTables[key];if(def.unavailable)throw Error("No connected source data to export");
 const rows=sortedSourceRows(selectSourceRows(source,report,key,filters,local),def.columns,p.query,p.sort);
 if(rows.length>100000)throw Error("Fixture export limit: 100000 rows; narrow the filters");
 const fields=["data_mode","table","source_scope","fixture_business_day","maturity","filter_from","filter_to",...p.visible];
 const scope=def.channel??(def.reference?"fixture-reference":key==="utilities"?"fixture-utility":"POLL");
 const maturity=r=>def.reference?"fixture-reference":def.channel?r.status:r.date===report.business_day||r.time?.slice(0,10)===report.business_day?"provisional":"fixture-historical";
 return "\uFEFF"+[fields.map(quote).join(","),...rows.map(r=>["fixture",key,scope,report.business_day,maturity(r),def.reference?null:filters.from,def.reference?null:filters.to,...p.visible.map(k=>r[k])].map(quote).join(","))].join("\r\n")+"\r\n";
}
