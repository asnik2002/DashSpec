// Read-only fixture table preferences and CSV. No production authorization or storage.
import {dataTables,selectSourceRows,sortedSourceRows} from "./source-data.mjs";
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const numeric=new Set(["cpu","value","purchased","rules","products","duration","rows","revision","coverage"]);
export function sourceFormats(id){return numeric.has(id)?["text","integer","decimal",...(["cpu","coverage"].includes(id)?["percent"]:[])]:["text"]}
const columnDefaults=ids=>Object.fromEntries(ids.map(id=>[id,{width:160,pinned:false,format:"text",highlight:"none"}]));
export function defaultSourceProfile(key){
 if(!Object.hasOwn(dataTables,key))throw Error("Unknown table");
 const keys=dataTables[key].columns.map(c=>c.key);return {visible:keys,size:50,query:{},sort:{key:keys[0],direction:keys[0]==="time"?-1:1},columns:columnDefaults(keys),density:"normal"};
}
export function validateSourceProfile(key,p){
 const d=defaultSourceProfile(key),allowed=d.visible;
 // Additive migration of the existing local schema, never a production contract.
 if(exact(p,["visible","size","query","sort"]))p={...p,columns:d.columns,density:d.density};
 if(!exact(p,["visible","size","query","sort","columns","density"])||!Array.isArray(p.visible)||!p.visible.length||new Set(p.visible).size!==p.visible.length||!p.visible.every(k=>allowed.includes(k))||![25,50,100,200].includes(p.size)||!exact(p.sort,["key","direction"])||!p.visible.includes(p.sort.key)||![-1,1].includes(p.sort.direction)||!p.query||typeof p.query!=="object"||Array.isArray(p.query)||Object.entries(p.query).some(([k,v])=>!p.visible.includes(k)||typeof v!=="string"||v.length>200||/[\u0000-\u001f\u007f]/.test(v))||!["compact","normal","comfortable"].includes(p.density)||!exact(p.columns,allowed))throw Error("Invalid source table preferences");
 const columns={};
 for(const id of allowed){const c=p.columns[id];if(!exact(c,["width","pinned","format","highlight"])||!Number.isInteger(c.width)||c.width<64||c.width>600||c.width%4!==0||typeof c.pinned!=="boolean"||!sourceFormats(id).includes(c.format)||!["none","missing","positive","negative","zero"].includes(c.highlight))throw Error("Invalid source column "+id);columns[id]={width:c.width,pinned:c.pinned,format:c.format,highlight:c.highlight}}
 return {visible:[...p.visible],size:p.size,query:Object.fromEntries(p.visible.filter(k=>Object.hasOwn(p.query,k)).map(k=>[k,p.query[k]])),sort:{key:p.sort.key,direction:p.sort.direction},columns,density:p.density};
}
export function encodeSourceProfile(key,p){return JSON.stringify({kind:"dashspec-fixture-source-profile",schema:2,table:key,preferences:validateSourceProfile(key,p)})}
export function decodeSourceProfile(key,raw){if(typeof raw!=="string"||raw.length>16384)throw Error("Invalid source profile size");const p=JSON.parse(raw);if(!exact(p,["kind","schema","table","preferences"])||p.kind!=="dashspec-fixture-source-profile"||![1,2].includes(p.schema)||p.table!==key||!(p.schema===1?exact(p.preferences,["visible","size","query","sort"]):exact(p.preferences,["visible","size","query","sort","columns","density"])))throw Error("Invalid source profile");return validateSourceProfile(key,p.preferences)}
export function sourceColumnLayout(key,profile){
 const p=validateSourceProfile(key,profile),ids=[...p.visible.filter(id=>p.columns[id].pinned),...p.visible.filter(id=>!p.columns[id].pinned)];
 let left=0;return ids.map(id=>{const c=p.columns[id],offset=c.pinned?left:null;if(c.pinned)left+=c.width;return {id,...c,left:offset}});
}
export function moveSourceColumn(key,profile,id,delta){
 const p=validateSourceProfile(key,profile),i=p.visible.indexOf(id);if(i<0||![-1,1].includes(delta))throw Error("Invalid column move");const j=i+delta;if(j>=0&&j<p.visible.length)[p.visible[i],p.visible[j]]=[p.visible[j],p.visible[i]];return p;
}
export function sourceCellValue(id,value,c,lang="ru"){
 if(value===null||value===undefined)return "—";
 if(typeof value!=="number"||!Number.isFinite(value))return String(value);
 if(c.format==="text")return String(value);
 const locale=lang==="en"?"en-US":"ru-RU";
 if(c.format==="percent"&&["cpu","coverage"].includes(id))return (id==="coverage"?value*100:value).toLocaleString(locale,{maximumFractionDigits:2})+" %";
 return (c.format==="integer"?Math.round(value):value).toLocaleString(locale,{maximumFractionDigits:c.format==="integer"?0:2});
}
export function sourceCellHighlight(value,c){
 if(c.highlight==="missing")return value===null||value===undefined?"missing":"";
 if(typeof value!=="number"||!Number.isFinite(value))return "";
 return (c.highlight==="zero"&&value===0||c.highlight==="positive"&&value>0||c.highlight==="negative"&&value<0)?c.highlight:"";
}
const quote=v=>{if(v==null)return '""';let s=String(v);if(typeof v==="string"&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
export function exportSourceCsv(source,report,key,filters,local,profile){
 const p=validateSourceProfile(key,profile),def=dataTables[key];if(def.unavailable)throw Error("No connected source data to export");
 const rows=sortedSourceRows(selectSourceRows(source,report,key,filters,local),def.columns,p.query,p.sort);
 if(rows.length>100000)throw Error("Fixture export limit: 100000 rows; narrow the filters");
 const visible=sourceColumnLayout(key,p).map(c=>c.id),fields=["data_mode","table","source_scope","fixture_business_day","maturity","filter_from","filter_to",...visible];
 const scope=def.channel??(def.reference?"fixture-reference":key==="utilities"?"fixture-utility":"POLL");
 const maturity=r=>def.reference?"fixture-reference":def.channel?r.status:r.date===report.business_day||r.time?.slice(0,10)===report.business_day?"provisional":"fixture-historical";
 return "\uFEFF"+[fields.map(quote).join(","),...rows.map(r=>["fixture",key,scope,report.business_day,maturity(r),def.reference?null:filters.from,def.reference?null:filters.to,...visible.map(k=>r[k])].map(quote).join(","))].join("\r\n")+"\r\n";
}
