import {createDataProvider} from "./enterprise-provider.mjs";
let active=null;
export function cancelNativeReport(){active?.abort();active=null}
const OPTIONS={programs:["product_id","observations","unique_users","peak_users"],users:["user_id","observations","unique_products","unique_devices"],computers:["device_id","observations","unique_users","unique_products"]};
export function mountNativeReport(host,{scope,lang="ru",dimension="programs",statusNode=null}){
 cancelNativeReport();if(!OPTIONS[dimension])throw Error("Invalid dimension");
 const controller=new AbortController();active=controller;
 const en=lang==="en",T=(a,b)=>en?b:a,make=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e};
 const panel=make("article");panel.className="panel";
 const title=make("h2",({programs:T("По программам","Programs"),users:T("По пользователям","Users"),computers:T("По компьютерам","Computers")})[dimension]+T(" · тестовая БД SQL Server"," · SQL Server test DB"));
 const note=make("p",T("Только подтверждённые агрегаты POLL; пропущенные дни не равны нулю. Несовместимые фильтры отклоняются, а не игнорируются.","Verified POLL aggregates only; missing days are not zero. Unsupported filters are rejected, not ignored."));
 const token=make("input");token.type="password";token.autocomplete="off";token.placeholder=T("Тестовый токен","Test token");token.setAttribute("aria-label",token.placeholder);
 const load=make("button",T("Загрузить","Load")),prev=make("button","←"),next=make("button","→"),status=make("p"),table=make("table"),head=make("thead"),tr=make("tr"),body=make("tbody");
 for(const label of [T("День UTC","UTC day"),...OPTIONS[dimension].map(k=>({product_id:T("ID ПО","Product ID"),user_id:T("ID пользователя","User ID"),device_id:T("ID компьютера","Computer ID"),observations:T("Наблюдения","Observations"),unique_users:T("Пользователи","Users"),peak_users:T("Пик пользователей","Peak users"),unique_products:T("Программы","Products"),unique_devices:T("Компьютеры","Computers")})[k]),T("Поколение","Generation")])tr.append(make("th",label));
 head.append(tr);table.append(head,body);prev.disabled=next.disabled=true;panel.append(title,note,token,load,status,table,prev,next);host.replaceChildren(panel);
 let offset=0,request=null,seq=0,pageRevision=null;const provider=createDataProvider();
 const selectors={},catalog=make("button",T("Загрузить SQL-справочники","Load SQL catalogs")),filterPanel=make("div");
 let catalogToken=null;
 for(const [key,label] of Object.entries({product_id:T("ПО","Product"),user_id:T("Пользователь","User"),device_id:T("Компьютер","Computer")})){
  const wrapper=make("label",label+" "),el=make("select"),all=make("option",T("Все","All"));all.value="";el.append(all);el.disabled=true;selectors[key]=el;wrapper.append(el);filterPanel.append(wrapper);
 }
 filterPanel.append(catalog);panel.insertBefore(filterPanel,load);
 catalog.onclick=async()=>{
  if(controller.signal.aborted)return;
  catalog.disabled=load.disabled=prev.disabled=next.disabled=true;catalogToken=null;pageRevision=null;body.replaceChildren();
  for(const el of Object.values(selectors)){el.selectedIndex=0;el.disabled=true}
  const current=new AbortController(),abort=()=>current.abort(),timer=setTimeout(abort,15000),credential=token.value;
  controller.signal.addEventListener("abort",abort,{once:true});
  try{
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const dimensions={product_id:"programs",user_id:"users",device_id:"computers"};
   const pages=await Promise.all(Object.entries(dimensions).map(async ([key,dimension])=>[key,await provider.catalog({dimension,start:scope.from,end:end.toISOString().slice(0,10),limit:1000,token:credential,signal:current.signal})]));
   if(controller.signal.aborted||credential!==token.value)return;
   for(const [key,page] of pages){const el=selectors[key],all=make("option",T("Все","All"));all.value="";el.replaceChildren(all);for(const item of page.items){const opt=make("option",String(item.id));opt.value=String(item.id);el.append(opt)}el.disabled=false}
   catalogToken=credential;message(pages.some(([,p])=>p.has_more)?T("SQL-справочники: первые 1000 ID каждого типа","SQL catalogs: first 1000 IDs per type"):T("SQL-справочники загружены","SQL catalogs loaded"));
  }catch(e){if(!controller.signal.aborted)message(T("Ошибка справочников: ","Catalog error: ")+e.message)}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(!controller.signal.aborted)catalog.disabled=load.disabled=false}
 };
 token.addEventListener("input",()=>{catalogToken=null;pageRevision=null;request?.abort();body.replaceChildren();for(const el of Object.values(selectors)){el.selectedIndex=0;el.disabled=true}prev.disabled=next.disabled=true});
 for(const el of Object.values(selectors))el.addEventListener("change",()=>{pageRevision=null;prev.disabled=next.disabled=true;body.replaceChildren();message(T("Фильтры изменены. Нажмите «Загрузить».","Filters changed. Click Load."))});

 function message(s){status.textContent=s;if(statusNode)statusNode.textContent=s}
 async function run(target,reload=false){
  if(controller.signal.aborted)return;if(reload)pageRevision=null;request?.abort();request=new AbortController();const current=request,n=++seq,credential=token.value;
  const abort=()=>current.abort();controller.signal.addEventListener("abort",abort,{once:true});const timer=setTimeout(abort,15000);
  for(const el of Object.values(selectors))el.disabled=true;
  catalog.disabled=load.disabled=prev.disabled=next.disabled=true;message(T("Загрузка серверного отчёта…","Loading server report…"));
  try{
   if(scope.channel!=="POLL")throw Error(T("Серверные агрегаты доступны только для POLL","Server aggregates support POLL only"));
   if([scope.product,scope.user,scope.device].some(v=>v!==""&&v!=null))throw Error(T("Сбросьте глобальные демо-фильтры до «Все»; используйте SQL-фильтры ниже.","Reset global fixture filters to All; use SQL filters below."));
   const filters=Object.fromEntries(Object.entries(selectors).map(([key,el])=>[key,el.value?Number(el.value):null]));
   if(Object.values(filters).some(v=>v!==null)&&catalogToken!==token.value)throw Error(T("Обновите SQL-справочники","Reload SQL catalogs"));
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const result=await provider.daily({mode:"test_database",dimension,start:scope.from,end:end.toISOString().slice(0,10),offset:target,limit:100,token:credential,signal:current.signal,page_revision:pageRevision,...filters});
   if(controller.signal.aborted||current.signal.aborted||n!==seq||credential!==token.value)return;
   const rows=result.items.map(row=>{const r=make("tr");for(const key of ["slot_day",...OPTIONS[dimension],"generation"])r.append(make("td",row[key]==null?"—":String(row[key])));return r});
   body.replaceChildren(...rows);pageRevision=result.page_revision;offset=target;message(T("SQL Server (тест) · строк: ","SQL Server (test) · rows: ")+rows.length+" · "+T("смещение ","offset ")+offset);
   prev.disabled=offset===0;next.disabled=!result.has_more;
  }catch(e){if(controller.signal.aborted||n!==seq)return;pageRevision=null;body.replaceChildren();message(T("Сервер недоступен или фильтр не поддерживается: ","Server unavailable or unsupported filter: ")+e.message)}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(n===seq&&!controller.signal.aborted){catalog.disabled=load.disabled=false;for(const el of Object.values(selectors))el.disabled=catalogToken!==token.value}}
 }
 load.onclick=()=>run(0,true);prev.onclick=()=>run(Math.max(0,offset-100));next.onclick=()=>run(offset+100);
}
export function mountNativePrograms(host,context){return mountNativeReport(host,{...context,dimension:"programs"})}
