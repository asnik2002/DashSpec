import {drainSteps,runSteps} from "./cooperative-work.mjs";
import {dimensionPredicate,dimensionValues} from "./dimension-filters.mjs";
// UI projections of synthetic observations. These are NOT SQL column names or source contracts.
import {agentFixtureRows,demoProducts,demoDeviceName} from "./report-model.mjs";
import {filterRows,isIndexedFixtureData} from "./model.mjs";
import {estimatePollUsage} from "./poll-usage.mjs";
const iso=t=>new Date(t).toISOString(),day=t=>t.slice(0,10),pad=n=>String(n).padStart(2,"0");
const validDay=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&day(iso(Date.parse(v)))===v;
const columns=items=>Object.freeze(items.map(([key,ru,en])=>Object.freeze({key,ru,en})));
export const processColumns=columns([
 ["time","Время UTC","Time UTC"],["product","Продукт","Product"],["group","Группа","Group"],["version","Версия","Version"],
 ["event","Событие","Event"],["activity","Тип активности","Activity type"],["foreground","Активное окно","Foreground window"],["cpu","CPU, %","CPU, %"],
 ["user","Пользователь","User"],["account","Учётная запись ОС","OS account"],["device","Компьютер","Computer"],["process","Процесс","Process"],["path","Путь","Path"],
 ["window","Окно","Window"],["source","Источник","Source"],["productId","ID продукта","Product ID"],["eventId","ID события","Event ID"],
 ["batch","Пакет приёма","Receipt batch"],["received","Принято UTC","Received UTC"],["date","Дата","Date"]]);
export const utilityColumns=columns([["time","Время UTC","Time UTC"],["product","Программа","Software"],["location","Локация","Location"],["project","Проект","Project"],["user","Пользователь","User"],["utility","Утилита","Utility"],["device","Компьютер","Computer"],["version","Версия","Version"]]);
const licensedColumns=columns([["time","Начало UTC","Start UTC"],["end","Конец UTC","End UTC"],["product","Продукт","Product"],["user","Пользователь","User"],["device","Компьютер","Computer"],["metric","Метрика","Metric"],["value","Значение","Value"],["unit","Единица","Unit"],["source","Источник","Source"],["record","Ссылка на запись","Record reference"],["quality","Качество","Quality"],["status","Статус дня","Day status"],["revision","Ревизия","Revision"],["coverage","Покрытие","Coverage"]]);
const productColumns=columns([["product","Продукт","Product"],["productId","ID продукта","Product ID"],["version","Версия","Version"],["group","Группа","Group"],["vendor","Вендор","Vendor"],["color","Цвет","Color"],["purchased","Куплено","Purchased"],["effective","Дата действия","Effective date"],["status","Статус","Status"],["rules","Правила","Rules"]]);
const ruleColumns=columns([["product","Продукт","Product"],["type","Тип","Type"],["value","Значение","Value"],["comment","Комментарий","Comment"],["status","Статус","Status"]]);
const vendorColumns=columns([["code","Код","Code"],["vendor","Название","Name"],["status","Статус","Status"],["products","Продуктов","Products"]]);
const directoryColumns=columns([["user","Пользователь","User"],["department","Подразделение","Department"],["location","Локация","Location"]]);
const queryColumns=columns([["time","Время UTC","Time UTC"],["connector","Коннектор","Connector"],["kind","Тип","Kind"],["duration","Длительность, мс","Duration, ms"],["rows","Строк","Rows"],["status","Статус","Status"],["preview","SQL (скрыто)","SQL (withheld)"]]);
const logColumns=columns([["time","Время UTC","Time UTC"],["level","Уровень","Level"],["category","Категория","Category"],["message","Сообщение (скрыто)","Message (withheld)"]]);
export const dataTables=Object.freeze({
 processes:{ru:"События программ · POLL",en:"Process observations · POLL",columns:processColumns},
 utilities:{ru:"События утилит",en:"Utility events",columns:utilityColumns},
 guard:{ru:"Guardant Net · наблюдения",en:"Guardant Net · observations",columns:licensedColumns,channel:"GUARD"},
 sessions:{ru:"Активные сессии · наблюдения",en:"Active sessions · observations",columns:licensedColumns,channel:"SESS-COUNT"},
 flex:{ru:"FlexLM · наблюдения",en:"FlexLM · observations",columns:licensedColumns,channel:"SESS-FLEX"},
 products:{ru:"Каталог ПО",en:"Software catalog",columns:productColumns,reference:true},
 rules:{ru:"Правила соответствия",en:"Mapping rules",columns:ruleColumns,reference:true},
 vendors:{ru:"Вендоры",en:"Vendors",columns:vendorColumns,reference:true},
 directory:{ru:"Справочник пользователей",en:"User directory",columns:directoryColumns,reference:true},
 queries:{ru:"SQL-диагностика",en:"SQL diagnostics",columns:queryColumns,reference:true,unavailable:true},
 logs:{ru:"Журнал сервера",en:"Server log",columns:logColumns,reference:true,unavailable:true}
});
const products=Object.freeze([...demoProducts,"SmartPlant SmartSketch","SmartPlant SPI","nanoCAD x64","ArchiCAD","AliveColors","AspenTech","Гидросистема","Изоляция","Пассат","Предклапан","ПВ-БЕЗОПАСНОСТЬ"]);
const vendorNames=["Autodesk","Autodesk","Autodesk","Autodesk","Dassault Systèmes","Siemens","Dassault Systèmes","АСКОН","AVEVA","Autodesk","Trimble","ANSYS","Hexagon","Hexagon","Нанософт","Graphisoft","AliveColors","AspenTech","НТП Трубопровод","НТП Трубопровод","НТП Трубопровод","НТП Трубопровод","Техсофт"];
const exe=["acad.exe","revit.exe","civil3d.exe","inventor.exe","sldworks.exe","ugraf.exe","cnext.exe","k3d.exe","e3d.exe","roamer.exe","tekla.exe","ansys.exe"];
const groupFor=p=>p==="SmartPlant SPI"?"SPI":p==="ANSYS"?"P&ID":"CAD";
export const defaultDevicePatterns=()=>({CAD:["CAD"],SPI:["SPI"],"P&ID":["SPPID","SPID"]});
export function validateDevicePatterns(value){const result={};for(const key of ["CAD","SPI","P&ID"]){const list=value?.[key]??(key==="P&ID"?value?.["R&D"]:undefined);if(!Array.isArray(list)||list.length>20||list.some(x=>typeof x!=="string"||!x.trim()||x.trim().length>64))throw Error("Invalid computer patterns");result[key]=[...new Set(list.map(x=>x.trim().toUpperCase()))]}return result}
export function readDevicePatterns(){try{return validateDevicePatterns(JSON.parse(localStorage.getItem("dashspec.device-patterns.v1")))}catch{return defaultDevicePatterns()}}
export function saveDevicePatterns(value){const result=validateDevicePatterns(value);localStorage.setItem("dashspec.device-patterns.v1",JSON.stringify(result));return result}
export function classifyDevice(device,patterns=defaultDevicePatterns()){const name=String(device).toUpperCase();return ["P&ID","SPI","CAD"].find(key=>patterns[key].some(x=>name.includes(x)))??null}
const canonicalSources=new WeakSet(),immutableSelections=new WeakSet(),selectionCache=new WeakMap();
const eventIndexes=new WeakMap();
const indexedFields=["product","user","device","utility","location","project","hour"];
function* eventIndexSteps(rows){
 const fields=new Map(indexedFields.map(k=>[k,new Map()])),days=new Map();
 for(let i=0;i<rows.length;i++){const r=rows[i],date=day(r.time);let dayIds=days.get(date);if(!dayIds)days.set(date,dayIds=[]);dayIds.push(i);const values={product:r.product,user:r.user,device:r.device,utility:r.utility,location:r.location,project:r.project,hour:r.time.slice(11,13)};
  for(const key of indexedFields){const value=values[key];if(value===undefined)continue;const map=fields.get(key);let ids=map.get(value);if(!ids)map.set(value,ids=[]);ids.push(i)}yield "source-index";
 }
 for(const map of fields.values())for(const [key,ids] of map){map.set(key,Uint32Array.from(ids));yield "source-index"}
 const times=new Uint32Array(rows.length);for(let i=0;i<times.length;i++){times[i]=i;yield "source-index"}for(const [date,ids] of days){days.set(date,Uint32Array.from(ids));yield "source-index"}return {fields,days,times};
}
export function createSourceCatalog(){const catalog=products.map((product,i)=>Object.freeze({product,productId:"DEMO-P"+pad(i+1),version:"DEMO-1",group:groupFor(product),vendor:vendorNames[i],color:["#4ca8a5","#6b91d3","#d1a253","#a58bd4"][i%4],purchased:i===0?60:i===1?48:i===2?45:i===3?5:i===4?5:20+(i*7)%41,effective:"2025-12-27",status:"fixture-synthetic-entitlement",rules:i<exe.length?1:0}));return Object.freeze(catalog)}
function* sourceFixtureSteps(){
 const catalog=createSourceCatalog();
 const byExe=new Map(exe.map((e,i)=>[e,catalog[i]]));
 const processes=[];let i=0;for(const r of agentFixtureRows()){
  const p=byExe.get(r.executable_name);processes.push({time:r.sample_time,product:p.product,group:p.group,version:p.version,event:"ProcessSeen",activity:null,foreground:null,cpu:r.cpu_percent,user:r.user_name,account:"DEMO\\"+r.user_name,device:r.computer_name,process:r.executable_name,path:"C:\\DemoSoftware\\"+r.executable_name,window:null,source:"POLL / fixture",productId:p.productId,eventId:"fixture-agent-"+i++,batch:"DEMO-BATCH-"+day(r.sample_time),received:iso(Date.parse(r.sample_time)+600000),date:day(r.sample_time)});yield "source-process";
 }
 // Independent examples of utility launch events. Never infer from process polling.
 const utilityNames=["Экспорт PDF","Проверка модели","Экспорт Excel","Проверка чертежа","Обновление спецификации","Отчёт по трубопроводам","Проверка коллизий","Экспорт Word","Проверка атрибутов","Сверка спецификаций","Экспорт IFC","Проверка координат","Пакетная печать","Проверка ссылок","Аудит модели","Обновление штампов"];
 const utilities=[];const start=Date.UTC(2025,11,27);
 for(let d=0;d<365;d++)for(let j=0;j<96+(d*17)%65;j++){
  const t=start+d*86400000+(7+((j*j+d*3)%13))*3600000+((d*13+j*7)%60)*60000;
  if(d===364&&new Date(t).getUTCHours()>=10)continue;
  const i=(d*3+j*5+Math.floor(j/7))%products.length;
  utilities.push({time:iso(t),product:products[i],location:"DEMO-LOC-"+pad(1+(d+j)%4),project:"DEMO-PROJECT-"+pad(1+(d*2+j)%6),user:"DEMO-U"+pad(1+(d*7+j*3)%36),utility:utilityNames[(d*5+j+Math.floor(j/3))%utilityNames.length],device:demoDeviceName(1+(d*11+j)%48),version:"DEMO-1"});yield "source-utilities";
 }
 const rules=exe.map((e,i)=>({product:products[i],type:"executable-example",value:e,comment:"fixture-only",status:"fixture"}));
 const vendors=[...new Set(vendorNames)].sort().map((vendor,i)=>({code:"DEMO-V"+pad(i+1),vendor,status:"fixture",products:catalog.filter(p=>p.vendor===vendor).length}));
 const directory=Array.from({length:36},(_,i)=>({user:"DEMO-U"+pad(i+1),department:"DEMO-DEPT-"+pad(1+i%4),location:"DEMO-LOC-"+pad(1+i%4)}));
 const licenseSamples=[];
 for(let d=0;d<365;d++)for(let h=8;h<18;h++){if(d===364&&h>=10)continue;for(const [i,p] of catalog.entries()){const rental=i===1,lowUse=i===0||i===2,insideRental=d>=249&&d<=270;const used=rental&&!insideRental?0:Math.floor(p.purchased*((d*13+h*7+i*11)%(lowUse?20:rental?35:96))/100);licenseSamples.push({time:iso(start+d*86400000+h*3600000),product:p.product,used,capacity:p.purchased,source:"DEMO synthetic license sample"});yield "source-licenses"}}
 for(const list of [processes,utilities,catalog,rules,vendors,directory,licenseSamples]){for(const row of list){Object.freeze(row);yield "source-freeze"}Object.freeze(list)}
 const result=Object.freeze({data_mode:"fixture",processes,utilities,products:catalog,rules,vendors,directory,licenseSamples});
 eventIndexes.set(processes,yield* eventIndexSteps(processes));eventIndexes.set(utilities,yield* eventIndexSteps(utilities));canonicalSources.add(result);return result;
}
export function createSourceFixture(){return drainSteps(sourceFixtureSteps())}
export function createSourceFixtureAsync(options){return runSteps(sourceFixtureSteps(),options)}
export function filterEvents(rows,f,local={}){
 if(!Array.isArray(rows)||!validDay(f.from)||!validDay(f.to)||f.from>f.to)throw Error("Invalid event filter");
 const global=[["product",f.product],["user",f.user],["device",f.device]].filter(([,v])=>v),extra=["utility","location","project","hour","product","user","device"].map(k=>[k,local[k]]).filter(([,v])=>v);
 const predicates=global.map(([k,v])=>[k,dimensionPredicate(v,k==="device")]);
 const index=eventIndexes.get(rows);
 if(index){
  const constraints=[...global.map(([k,v])=>[k,dimensionValues(v)]).filter(([k,v])=>v.length&&(k!=="device"||!v.some(x=>x.startsWith("@contains:")))),...extra.map(([k,v])=>[k,[v]])];
  let groups=null,count=rows.length;
  for(const [key,values] of constraints){
   const map=index.fields.get(key);if(!map)continue;
   const lists=values.map(v=>map.get(v)).filter(Boolean),size=lists.reduce((n,ids)=>n+ids.length,0);
   if(size<count){groups=lists;count=size}if(!count)return [];
  }
  const days=[];let dayCount=0;
  for(const [date,ids] of index.days)if(date>=f.from&&date<=f.to){days.push(ids);dayCount+=ids.length}
  if(dayCount<count){groups=days;count=dayCount}
  let source=index.times;
  if(groups){if(groups.length===1)source=groups[0];else{source=new Uint32Array(count);let offset=0;for(const ids of groups){source.set(ids,offset);offset+=ids.length}source.sort()}}
  const result=[];
  for(const id of source){const r=rows[id],d=day(r.time);if(d<f.from||d>f.to)continue;if(!predicates.every(([k,match])=>match(r[k]))||!extra.every(([k,v])=>(k==="hour"?r.time.slice(11,13):r[k])===v))continue;result.push(r)}
  return result;
 }
 return rows.filter(r=>{const d=day(r.time);return d>=f.from&&d<=f.to&&predicates.every(([k,match])=>match(r[k]))&&extra.every(([k,v])=>(k==="hour"?r.time.slice(11,13):r[k])===v)});
}
export function selectSourceRows(source,report,key,f,local={}){
 if(source?.data_mode!=="fixture"||report?.data_mode!=="fixture"||!Object.hasOwn(dataTables,key))throw Error("Fixture table required");
 // Only source snapshots created here and explicitly indexed reports qualify.
 // Mutable callers and non-string filter values always use the uncached path.
 const globalKeys=["from","to","product","user","device"],localKeys=["utility","location","project","hour","product","user","device"];
 const plain=(obj,keys)=>obj&&[Object.prototype,null].includes(Object.getPrototypeOf(obj))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(obj,k);return d?Object.hasOwn(d,"value")&&d.enumerable&&(d.value===undefined||typeof d.value==="string"):!(k in obj)});
 if(canonicalSources.has(source)&&isIndexedFixtureData(report)&&plain(f,globalKeys)&&plain(local,localKeys)){
  const values=[...globalKeys.map(k=>f[k]),...localKeys.map(k=>local[k])];
  let reports=selectionCache.get(source);if(!reports){reports=new WeakMap();selectionCache.set(source,reports)}
  let cache=reports.get(report);if(!cache){cache=new Map();reports.set(report,cache)}
  const token=JSON.stringify([key,...values.map(v=>v===undefined?null:v)]);
  if(cache.has(token)){const hit=cache.get(token);cache.delete(token);cache.set(token,hit);return hit}
  const rows=computeSourceRows(source,report,key,f,local);
  for(const row of rows)Object.freeze(row);Object.freeze(rows);immutableSelections.add(rows);
  if(cache.size>=4)cache.delete(cache.keys().next().value);cache.set(token,rows);return rows;
 }
 return computeSourceRows(source,report,key,f,local);
}
function computeSourceRows(source,report,key,f,local){
 const def=dataTables[key];
 if(def.unavailable)return [];
 if(def.channel)return filterRows(report,{...f,channel:def.channel}).map(r=>({time:r.period.from,end:r.period.to,product:r.dimensions.product_id,user:r.dimensions.user_id,device:r.dimensions.device_id,metric:r.metric_id,value:r.value,unit:r.unit,source:r.source.channel_id,record:r.source.source_record_refs.join("; "),quality:r.quality,status:r.day_status,revision:r.source.revision,coverage:r.coverage}));
 if(def.reference)return source[key]; // Reference snapshot, not period events; explicitly labelled in UI.
 return filterEvents(source[key],f,local);
}
function tableControls(rows,cols,query,sort){
 if(!Array.isArray(rows)||!Array.isArray(cols)||!query||typeof query!=="object"||Array.isArray(query)||!sort||typeof sort!=="object")throw Error("Invalid table controls");
 const keys=new Set(cols.map(c=>c.key));if(!keys.has(sort.key)||![1,-1].includes(sort.direction)||Object.keys(query).some(k=>!keys.has(k)||typeof query[k]!=="string"||query[k].length>200))throw Error("Invalid table controls");
 const predicates=Object.entries(query).filter(([,v])=>v.trim()).map(([k,v])=>[k,v.trim().toLocaleLowerCase()]).sort((a,b)=>a[0].localeCompare(b[0]));
 return predicates;
}
export function sortedSourceRows(rows,cols,query,sort){
 const predicates=tableControls(rows,cols,query,sort);
 return applyTableControls(rows,predicates,sort);
}
const matchesTable=(r,predicates)=>predicates.every(([k,v])=>String(r[k]??"").toLocaleLowerCase().includes(v));
function applyTableControls(rows,predicates,sort){
 const found=rows.filter(r=>matchesTable(r,predicates));
 const compare=(a,b)=>{const x=a[sort.key],y=b[sort.key];if(x==null)return y==null?0:1;if(y==null)return -1;return sort.direction*(typeof x==="number"&&typeof y==="number"?x-y:(sort.key==="time"||sort.key==="date"||sort.key==="received"||sort.key==="end"?String(x)<String(y)?-1:String(x)>String(y)?1:0:String(x).localeCompare(String(y))))};
 return found.sort(compare);
}
function validatePage(offset,size){
 if(!Number.isSafeInteger(offset)||offset<0||![25,50,100,200].includes(size))throw Error("Invalid table page");
}
function slicePage(found,offset,size){
 const last=Math.max(0,Math.ceil(found.length/size)-1),page=Math.min(offset,last);
 return {rows:found.slice(page*size,(page+1)*size),total:found.length,page,last};
}
export function tablePage(rows,cols,query,sort,offset,size){
 validatePage(offset,size);return slicePage(sortedSourceRows(rows,cols,query,sort),offset,size);
}
// Keep only the current query and its sort per mounted table. Paging and size
// changes do not refilter/resort the immutable fixture selection.
export function createSourcePager(rows,cols){
 let token=null,found=null,calculations=0,sorts=0,ordered=null,orderKey=null;
 return Object.freeze({get calculations(){return calculations},get sorts(){return sorts},page(query,sort,offset,size){
  validatePage(offset,size);const predicates=tableControls(rows,cols,query,sort);
  const next=JSON.stringify([sort.key,sort.direction,predicates]);
  if(!immutableSelections.has(rows)||next!==token){
   const key=JSON.stringify([sort.key,sort.direction]),immutable=immutableSelections.has(rows);
   if(!immutable||key!==orderKey){ordered=null;orderKey=key}
   if(immutable&&ordered)found=predicates.length?ordered.filter(r=>matchesTable(r,predicates)):ordered;
   else{found=applyTableControls(rows,predicates,sort);sorts++;if(immutable&&!predicates.length)ordered=found}
   token=next;calculations++;
  }
  return slicePage(found,offset,size);
 }});
}
const countBy=(rows,key)=>{const m=new Map();for(const r of rows){const k=key==="hour"?r.time.slice(11,13):r[key];m.set(k,(m.get(k)||0)+1)}return [...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));};
export function utilityHourMatrix(rows){
 const counts=new Map();let max=0;
 for(const r of rows){const hour=r.time.slice(11,13);if(!/^([01][0-9]|2[0-3])$/.test(hour)||typeof r.utility!=="string"||!r.utility)throw Error("Invalid utility event");
  if(!counts.has(r.utility))counts.set(r.utility,Array(24).fill(null));
  const cells=counts.get(r.utility),i=Number(hour);cells[i]=(cells[i]??0)+1;max=Math.max(max,cells[i]);
 }
 return {max,rows:[...counts].map(([name,cells])=>({name,cells,total:cells.reduce((a,b)=>a+(b??0),0)})).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name))};
}
export function utilitySummary(rows){
 const groups=Object.fromEntries(["location","project","product","user","utility","hour"].map(k=>[k,countBy(rows,k)]));
 const devices=new Set();for(const row of rows)devices.add(row.device);
 return {total:rows.length,unique:groups.utility.length,users:groups.user.length,devices:devices.size,groups};
}
const max=arr=>arr.length?arr.reduce((a,b)=>Math.max(a,b),-Infinity):null,min=arr=>arr.length?arr.reduce((a,b)=>Math.min(a,b),Infinity):null,unique=(rows,key)=>new Set(rows.map(r=>r[key])).size;
const round=n=>n===null?null:Math.round(n*100)/100;
const executiveCache=new WeakMap(), verifiedExecutiveSources=new WeakSet();
function immutableExecutiveSource(source){
 if(verifiedExecutiveSources.has(source))return true;
 if(!Object.isFrozen(source)||![source.products,source.directory,source.licenseSamples].every(list=>Array.isArray(list)&&Object.isFrozen(list)&&list.every(Object.isFrozen)))return false;
 verifiedExecutiveSources.add(source);return true;
}
export function executiveSummary(report,source,f){
 if(report?.data_mode!=="fixture"||source?.data_mode!=="fixture")throw Error("Fixture only");
 if(!isIndexedFixtureData(report)||!immutableExecutiveSource(source))return computeExecutiveSummary(report,source,f);
 let sources=executiveCache.get(report);if(!sources){sources=new WeakMap();executiveCache.set(report,sources)}
 let entries=sources.get(source);if(!entries){entries=new Map();sources.set(source,entries)}
 const key=JSON.stringify([f.from,f.to,f.product??"",f.user??"",f.device??"",readDevicePatterns()]);
 if(entries.has(key))return entries.get(key);
 const result=computeExecutiveSummary(report,source,f);
 if(entries.size>=40)entries.delete(entries.keys().next().value);
 for(const value of Object.values(result))if(Array.isArray(value)){for(const row of value)if(Array.isArray(row))Object.freeze(row);Object.freeze(value)}
 Object.freeze(result);entries.set(key,result);return result;
}
function computeExecutiveSummary(report,source,f){
 if(report.data_mode!=="fixture"||source.data_mode!=="fixture")throw Error("Fixture only");
 const selected=filterRows(report,{...f,channel:"POLL"}),usage=estimatePollUsage(selected),rows=selected.filter(r=>r.value===1).map(r=>({product:r.dimensions.product_id,user:r.dimensions.user_id,device:r.dimensions.device_id,time:r.period.from,date:day(r.period.from)}));
 const daily=new Map(),slots=new Map(),byUser=new Map(),byUserSlot=new Map(),byDeviceSlot=new Map(),byDevice=new Map(),byProduct=new Map(),userTime=new Map(),userPeak=new Map(),productDaySlot=new Map();
 for(const r of rows){
  if(!daily.has(r.date))daily.set(r.date,[]);daily.get(r.date).push(r);
  if(!slots.has(r.time))slots.set(r.time,[]);slots.get(r.time).push(r);
  if(!byUser.has(r.user))byUser.set(r.user,new Set());byUser.get(r.user).add(r.product);
  if(!byDevice.has(r.device))byDevice.set(r.device,new Set());byDevice.get(r.device).add(r.product);
  if(!byProduct.has(r.product))byProduct.set(r.product,new Set());byProduct.get(r.product).add(r.user);
  if(!userTime.has(r.user))userTime.set(r.user,new Set());userTime.get(r.user).add(r.time);
  const k=JSON.stringify([r.user,r.time]);if(!byUserSlot.has(k))byUserSlot.set(k,new Set());byUserSlot.get(k).add(r.product);
  const dk=JSON.stringify([r.device,r.time]);if(!byDeviceSlot.has(dk))byDeviceSlot.set(dk,new Set());byDeviceSlot.get(dk).add(r.product);
  const pk=JSON.stringify([r.product,r.date,r.time]);if(!productDaySlot.has(pk))productDaySlot.set(pk,new Set());productDaySlot.get(pk).add(r.device);
 }
 const days=[...daily.values()],workdays=days.filter(a=>{const d=new Date(a[0].date).getUTCDay();return d>0&&d<6});
 const productMatch=dimensionPredicate(f.product),userMatch=dimensionPredicate(f.user);
 const catalog=source.products.filter(p=>productMatch(p.product));
 const patterns=readDevicePatterns();const category=c=>{const selected=rows.filter(r=>classifyDevice(r.device,patterns)===c),d=new Map();for(const r of selected){if(!d.has(r.date))d.set(r.date,new Set());d.get(r.date).add(r.device)}const denominator=[...d.values()].reduce((s,v)=>s+v.size,0);return [max([...d.values()].map(s=>s.size)),denominator?round(selected.length/12)+" / "+round(selected.length/12/denominator):null]};
 const [cad,cadHours]=category("CAD"),[spi,spiHours]=category("SPI"),[rnd,rndHours]=category("P&ID");
 const short=usage.sessions.filter(s=>s.minutes===5).map(s=>{const [product,user,device]=JSON.parse(s.identity);return {product,user,device}});

 const licenseSlots=new Map(),licenseProducts=new Map();
 if(!f.user&&!f.device)for(const sample of source.licenseSamples??[]){if(day(sample.time)<f.from||day(sample.time)>f.to||!productMatch(sample.product))continue;
  const slot=licenseSlots.get(sample.time)??[0,0];slot[0]+=sample.used;slot[1]+=sample.capacity;licenseSlots.set(sample.time,slot);
  const product=licenseProducts.get(sample.product)??[0,0];product[0]+=sample.used;product[1]+=sample.capacity;licenseProducts.set(sample.product,product)}
 const utilization=[...licenseSlots.values()].filter(x=>x[1]>0).map(x=>round(100*x[0]/x[1]));
 const licenseRanking=[...licenseProducts].map(([name,x])=>[name,round(100*x[0]/x[1])]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const licenseUnderused=licenseRanking.filter(([,value])=>value<20).slice().sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]));
 const licenseNearCapacity=licenseRanking.filter(([,value])=>value>=85);
 // Fixture-only observed activity; no inference of actual absence outside observed closed days.
 const closedDays=new Set(selected.filter(r=>r.day_status==="closed"&&r.value!==null).map(r=>day(r.period.from)));
 const activeDays=new Map();for(const r of rows){if(!closedDays.has(r.date))continue;const set=activeDays.get(r.user)??new Set();set.add(r.date);activeDays.set(r.user,set)}
 const eligible=source.directory.filter(r=>userMatch(r.user));
 const inactivityAvailable=closedDays.size>0&&!f.device;
 const inactive=inactivityAvailable?eligible.filter(r=>(activeDays.get(r.user)?.size??0)/closedDays.size<0.2).length:null;
 const everyday=inactivityAvailable?eligible.filter(r=>(activeDays.get(r.user)?.size??0)===closedDays.size).length:null;
 const neverLaunched=selected.length&&!f.user&&!f.device?catalog.filter(p=>!byProduct.has(p.product)).length:null;
 const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
 const cards=[catalog.length+" / "+new Set(catalog.map(p=>p.productId+"|"+p.version)).size,rows.length?unique(rows,"user"):null,rows.length?unique(rows,"device"):null,round(usage.deviceMinutes===null?null:usage.deviceMinutes/60),
 round(avg([...byUserSlot.values()].map(x=>x.size))),max(days.map(r=>unique(r,"user"))),max(days.map(r=>unique(r,"device"))),round(max(days.map(r=>r.length/12))),
 round(avg([...byDeviceSlot.values()].map(x=>x.size))),min(workdays.map(r=>unique(r,"user"))),min(workdays.map(r=>unique(r,"device"))),round(min(workdays.map(r=>r.length/12))),
 neverLaunched,inactive,cad,cadHours,
 max([...slots.values()].map(r=>unique(r,"product"))),max([...slots.values()].map(r=>unique(r,"user"))),spi,spiHours,
 max([...byUserSlot.values()].map(s=>s.size)),everyday,rnd,rndHours];
 for(const [k,v] of byUserSlot){const [user]=JSON.parse(k);userPeak.set(user,Math.max(userPeak.get(user)??0,v.size))}
 const rank=items=>items.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const rankingUsers=rank([...userPeak]),rankingProducts=rank([...byProduct].map(([k,v])=>[k,v.size])),rankingHours=rank([...userTime].map(([k,v])=>[k,round(v.size/12)]));
 const observedUsers=new Set(rows.map(r=>r.user)),directory=source.directory.filter(r=>observedUsers.has(r.user)),observedProducts=new Set(rows.map(r=>r.product));
 const entitlementRows=catalog.filter(p=>observedProducts.has(p.product));
 const purchased=entitlementRows.length&&entitlementRows.every(p=>p.status==="fixture-synthetic-entitlement"&&Number.isInteger(p.purchased)&&p.purchased>0&&p.effective<=f.from)?entitlementRows.reduce((sum,p)=>sum+p.purchased,0):null;
 const dailyProgramPeak=new Map();for(const [key,devices] of productDaySlot){const [product,date]=JSON.parse(key),k=JSON.stringify([product,date]);dailyProgramPeak.set(k,Math.max(dailyProgramPeak.get(k)??0,devices.size))}
 const peakDurations=[],productDayGroups=new Map();for(const [key,devices] of productDaySlot){const [product,date,time]=JSON.parse(key),k=JSON.stringify([product,date]);if(!productDayGroups.has(k))productDayGroups.set(k,[]);productDayGroups.get(k).push({time:Date.parse(time),count:devices.size})}
 for(const slots of productDayGroups.values()){slots.sort((a,b)=>a.time-b.time);const peak=Math.max(0,...slots.map(x=>x.count));let run=0,longest=0,previous=null;for(const slot of slots){if(slot.count===peak&&slot.count>0&&previous!==null&&slot.time-previous===300000)run+=5;else run=slot.count===peak&&slot.count>0?5:0;longest=Math.max(longest,run);previous=slot.time}if(peak>0)peakDurations.push(longest)}
 const stats={softwarePerComputer:[...byDevice.values()].map(x=>x.size),softwarePerUser:[...byUser.values()].map(x=>x.size),simultaneousSoftwarePerUser:[...byUserSlot.values()].map(x=>x.size),simultaneousSoftwarePerComputer:[...byDeviceSlot.values()].map(x=>x.size),dailyPeakComputersPerSoftware:[...dailyProgramPeak.values()],peakDurationMinutes:peakDurations,sessionMinutes:usage.sessions.map(x=>x.minutes),dailyActiveComputers:days.map(x=>unique(x,"device"))};
 const totals=[observedProducts.size,observedUsers.size,unique(directory,"location"),unique(source.products.filter(r=>observedProducts.has(r.product)),"vendor"),purchased,unique(directory,"department")];
 return {cards,short:usage.sessionCount===null?[null,null,null,null]:[unique(short,"product"),unique(short,"user"),unique(short,"device"),short.length],provisional:selected.some(r=>r.day_status==="provisional"),users:rankingUsers,products:rankingProducts,hours:rankingHours,totals,first:rows.length?rows.reduce((a,r)=>r.time<a?r.time:a,rows[0].time):null,deviceMinutes:usage.deviceMinutes,observations:rows.length,stats,licenseAverage:utilization.length?round(avg(utilization)):null,licenseRanking,licenseUnderused,licenseNearCapacity};
}
