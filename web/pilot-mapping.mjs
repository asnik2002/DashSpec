// Offline mapping editor for the existing metadata-only preflight contract.
const domains=["programs","utilities"],identifier=/^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const required=d=>["record_id","event_time",d==="programs"?"product":"utility","user","device"];
const optional=d=>d==="programs"?["modified_time"]:["modified_time","product"];
const object=o=>o!==null&&typeof o==="object"&&!Array.isArray(o);
const keys=(o,expected)=>object(o)&&Object.keys(o).length===expected.length&&expected.every(k=>Object.hasOwn(o,k));
export function validatePilotMapping(o){
 if(!keys(o,domains))return "domains";
 for(const d of domains){
  const s=o[d];
  if(!keys(s,["database","schema","object","columns"])||typeof s.database!=="string"||!s.database.trim()||[...s.database].length>128||/[\u0000-\u001f\u007f]/u.test(s.database))return d+":source";
  if(!identifier.test(s.schema)||typeof s.schema!=="string"||!identifier.test(s.object)||typeof s.object!=="string")return d+":object";
  const c=s.columns,r=required(d);
  if(!object(c)||r.some(k=>!Object.hasOwn(c,k))||Object.keys(c).some(k=>!r.includes(k)&&!optional(d).includes(k)))return d+":columns";
  const v=Object.values(c);
  if(v.some(x=>typeof x!=="string"||!identifier.test(x))||new Set(v.map(x=>x.toLowerCase())).size!==v.length)return d+":columns";
 }
 if(o.programs.database.toLocaleLowerCase()===o.utilities.database.toLocaleLowerCase())return "distinct_databases";
 return null;
}
export function renderPilotMapping(host,lang,notify=()=>{},draft=null){
 const L=(ru,en)=>lang==="ru"?ru:en,el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const root=el("section");root.className="panel pilot-mapping";const area=el("div"),status=el("p");status.setAttribute("role","status");
 root.append(el("h3",L("Мастер карты двух SQL Server источников","Two SQL Server source mapping wizard")),el("p",L("Укажите утверждённые DBA физические имена. Форма не подключается к БД, не запрашивает пароль и не сохраняет карту в браузере. Экспортируйте JSON вне каталога приложения.","Enter DBA-approved physical identifiers. This form makes no database connections, asks for no password and does not store the mapping in the browser. Export JSON outside the installation folder.")),area);
 const inputs={};
 for(const d of domains){
  const box=el("fieldset");box.append(el("legend",d==="programs"?L("База программ","Programs database"):L("База утилит","Utilities database")));inputs[d]={};
  const list=[["database",L("Имя базы","Database name")],["schema",L("Схема","Schema")],["object",L("Таблица или представление","Table or view")],...required(d).map(k=>["columns."+k,k]),...optional(d).map(k=>["columns."+k,k+L(" (необязательно)"," (optional)")])];
  for(const [key,caption] of list){const label=el("label",caption),input=el("input");input.type="text";input.maxLength=128;input.autocomplete="off";input.spellcheck=false;label.append(input);box.append(label);inputs[d][key]=input}
  area.append(box);
 }
 if(draft)for(const d of domains)for(const [k,input] of Object.entries(inputs[d]))if(typeof draft[d]?.[k]==="string")input.value=draft[d][k];
 const collect=()=>Object.fromEntries(domains.map(d=>[d,{database:inputs[d].database.value.trim(),schema:inputs[d].schema.value.trim(),object:inputs[d].object.value.trim(),columns:Object.fromEntries([...required(d),...optional(d)].filter(k=>required(d).includes(k)||inputs[d]["columns."+k].value.trim()).map(k=>[k,inputs[d]["columns."+k].value.trim()]))}]));
 const apply=o=>{for(const d of domains)for(const [k,input] of Object.entries(inputs[d]))input.value=k.startsWith("columns.")?o[d].columns[k.slice(8)]??"":o[d][k]};
 const validate=()=>{const map=collect(),error=validatePilotMapping(map);status.textContent=error?L("Проверьте обязательные поля, уникальность и допустимые имена: ","Check required fields, uniqueness and supported identifiers: ")+error:L("Формат корректен; фактический SQL-доступ не проверен.","Format valid; SQL access not verified.");return error?null:map};
 const button=(caption,action)=>{const b=el("button",caption);b.type="button";b.onclick=action;return b};
 const file=el("input");file.type="file";file.accept=".json,application/json";file.setAttribute("aria-label",L("Загрузить карту JSON","Load JSON mapping"));file.onchange=async()=>{try{const f=file.files?.[0];if(!f||f.size>65536)throw Error();const o=JSON.parse(await f.text());if(validatePilotMapping(o))throw Error();apply(o);validate();notify()}catch{status.textContent=L("Файл отклонён. Не изменено.","File rejected. No changes.")}finally{file.value=""}};
 const save=button(L("Скачать pilot.local.json","Download pilot.local.json"),()=>{const map=validate();if(!map)return;const url=URL.createObjectURL(new Blob([JSON.stringify(map,null,2)+"\n"],{type:"application/json"}));const a=el("a");a.href=url;a.download="pilot.local.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify()});
 root.append(file,button(L("Проверить карту","Validate mapping"),validate),save,status);
 host.append(root);
 // In-memory draft only: preserve even incomplete input when switching UI language.
 return {draft:()=>Object.fromEntries(domains.map(d=>[d,Object.fromEntries(Object.entries(inputs[d]).map(([k,input])=>[k,input.value]))]))};
}
