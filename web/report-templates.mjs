// Named local report-layout templates. Never store filters, observations, credentials or role assignments.
import {validateReportConfig} from "./report-settings.mjs";
const key="dashspec.fixture.report-templates.v1",max=20;
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const nameOk=n=>typeof n==="string"&&n.trim()===n&&n.length>0&&n.length<=64&&!/[\u0000-\u001f\u007f]/.test(n);
export function validateTemplates(x){
 if(!exact(x,["schema","items"])||x.schema!==1||!Array.isArray(x.items)||x.items.length>max)throw Error("Invalid template collection");
 const seen=new Set(),items=x.items.map(t=>{if(!exact(t,["name","config"])||!nameOk(t.name)||seen.has(t.name.toLowerCase()))throw Error("Invalid or duplicate template name");seen.add(t.name.toLowerCase());return {name:t.name,config:validateReportConfig(t.config)}});
 return {schema:1,items};
}
export function readTemplates(storage=localStorage){const raw=storage.getItem(key);if(raw===null)return {schema:1,items:[]};if(raw.length>1024*1024)throw Error("Template size limit");return validateTemplates(JSON.parse(raw))}
function writeTemplates(c,storage){const v=validateTemplates(c),raw=JSON.stringify(v);if(raw.length>1024*1024)throw Error("Template size limit");storage.setItem(key,raw);return v}
export function saveTemplate(name,config,storage=localStorage){const c=readTemplates(storage);if(!nameOk(name)||c.items.some(t=>t.name.toLowerCase()===name.toLowerCase()))throw Error("Choose a unique template name");return writeTemplates({...c,items:[...c.items,{name,config}]},storage)}
export function loadTemplate(name,storage=localStorage){const t=readTemplates(storage).items.find(t=>t.name===name);if(!t)throw Error("Template not found");return validateReportConfig(t.config)}
export function removeTemplate(name,storage=localStorage){const c=readTemplates(storage);if(!c.items.some(t=>t.name===name))throw Error("Template not found");return writeTemplates({...c,items:c.items.filter(t=>t.name!==name)},storage)}
