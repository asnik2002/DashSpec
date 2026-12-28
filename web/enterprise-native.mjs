import {createDataProvider} from "./enterprise-provider.mjs";
let active=null;
export function cancelNativeReport(){active?.abort();active=null}
const OPTIONS={programs:["product_id","observations","unique_users","peak_users"],users:["user_id","observations","unique_products","unique_devices"],computers:["device_id","observations","unique_users","unique_products"]};
export function mountNativeReport(host,{scope,lang="ru",dimension="programs",statusNode=null,dataProvider=null}){
 cancelNativeReport();if(!OPTIONS[dimension])throw Error("Invalid dimension");
 const controller=new AbortController();active=controller;
 const en=lang==="en",T=(a,b)=>en?b:a,make=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e};
 const panel=make("article");panel.className="panel";
 const title=make("h2",({programs:T("По программам","Programs"),users:T("По пользователям","Users"),computers:T("По компьютерам","Computers")})[dimension]+T(" · тестовая БД SQL Server"," · SQL Server test DB"));
 const note=make("p",T("Тестовые агрегаты POLL; пропущенные дни не равны нулю. Несовместимые фильтры отклоняются, а не игнорируются.","Test POLL aggregates; missing days are not zero. Unsupported filters are rejected, not ignored."));
 const token=make("input");token.type="password";token.autocomplete="off";token.placeholder=T("Тестовый токен","Test token");token.setAttribute("aria-label",token.placeholder);
 const load=make("button",T("Загрузить","Load")),prev=make("button","←"),next=make("button","→"),status=make("p"),table=make("table"),head=make("thead"),tr=make("tr"),body=make("tbody");
 for(const label of [T("День UTC","UTC day"),...OPTIONS[dimension].map(k=>({product_id:T("ID ПО","Product ID"),user_id:T("ID пользователя","User ID"),device_id:T("ID компьютера","Computer ID"),observations:T("Наблюдения","Observations"),unique_users:T("Пользователи","Users"),peak_users:T("Пик пользователей","Peak users"),unique_products:T("Программы","Products"),unique_devices:T("Компьютеры","Computers")})[k]),T("Поколение","Generation")])tr.append(make("th",label));
 head.append(tr);table.append(head,body);prev.disabled=next.disabled=true;panel.append(title,note,token,load,status,table,prev,next);host.replaceChildren(panel);
 let offset=0,request=null,seq=0,pageRevision=null,reportPage=null;const provider=dataProvider??createDataProvider();
 const selectors={},paging={},pages={},selectedIds={},catalog=make("button",T("Загрузить SQL-справочники","Load SQL catalogs")),filterPanel=make("div");
 const dimensions={product_id:"programs",user_id:"users",device_id:"computers"},catalogLimit=1000;
 let catalogRequired=false,catalogWindow=null,catalogToken=null,catalogRequest=null,catalogSeq=0,catalogBusy=false,reportBusy=false;
 function clearReport(){reportPage=null;pageRevision=null;offset=0;prev.disabled=next.disabled=true;body.replaceChildren()}
 function updateCatalogControls(){
  const ready=catalogToken===token.value&&!catalogBusy&&!reportBusy;
  catalog.disabled=catalogBusy||reportBusy;load.disabled=catalogBusy||reportBusy||(catalogRequired&&!ready);
  for(const [key,el] of Object.entries(selectors)){
   const page=pages[key],nav=paging[key];el.disabled=!ready||!page;
   nav.clear.disabled=!ready||!selectedIds[key].size;
   nav.back.disabled=!ready||!page||page.offset===0;
   nav.forward.disabled=!ready||!page||!page.has_more||page.offset+catalogLimit>100000;
  }
 }
 function clearCatalogs(){
  catalogToken=null;catalogWindow=null;
  for(const [key,el] of Object.entries(selectors)){
   delete pages[key];selectedIds[key].clear();el.replaceChildren();el.value="";
   paging[key].label.textContent="";paging[key].selection.textContent="";
  }
 }
 function setCatalogPage(key,page){
  pages[key]=page;const el=selectors[key];el.replaceChildren();
  for(const item of page.items){const opt=make("option",String(item.id));opt.value=String(item.id);opt.selected=selectedIds[key].has(item.id);el.append(opt)}
  paging[key].label.textContent=T("Смещение ","Offset ")+page.offset+" · "+page.items.length;
  showSelection(key);
 }
 function showSelection(key){
  const ids=[...selectedIds[key]].sort((a,b)=>a-b);
  paging[key].selection.textContent=ids.length?T("Выбрано: ","Selected: ")+ids.length+" · "+ids.join(", "):T("Все ID","All IDs");
 }
 function changeSelection(key){
  const el=selectors[key],page=pages[key];
  if(!page||catalogBusy||reportBusy||catalogToken!==token.value)return;
  const chosen=new Set(selectedIds[key]);
  for(const item of page.items)chosen.delete(item.id);
  const available=new Set(page.items.map(item=>item.id));
  for(const opt of el.selectedOptions){const id=Number(opt.value);if(!available.has(id))return;chosen.add(id)}
  if(chosen.size>100){
   setCatalogPage(key,page);message(T("Не более 100 ID на измерение; выбор не изменён.","Maximum 100 IDs per dimension; selection unchanged."));return;
  }
  selectedIds[key]=chosen;clearReport();showSelection(key);updateCatalogControls();
  message(T("Фильтры изменены. Нажмите «Загрузить».","Filters changed. Click Load."));
 }
 for(const [key,label] of Object.entries({product_id:T("ПО","Product"),user_id:T("Пользователь","User"),device_id:T("Компьютер","Computer")})){
  const wrapper=make("label",label+" "),el=make("select");el.disabled=true;selectedIds[key]=new Set();el.multiple=true;el.size=4;el.title=T("Ctrl: выбрать несколько ID на странице (до 100 всего)","Ctrl: select multiple IDs on page (up to 100 total)");selectors[key]=el;wrapper.append(el);
  const back=make("button","‹"),forward=make("button","›"),pageLabel=make("span"),selection=make("span"),clear=make("button",T("Все ID","All IDs"));back.type=forward.type=clear.type="button";
  back.setAttribute("aria-label",label+" · "+T("предыдущая страница","previous page"));forward.setAttribute("aria-label",label+" · "+T("следующая страница","next page"));
  back.disabled=forward.disabled=clear.disabled=true;clear.setAttribute("aria-label",label+" · "+T("сбросить выбор","clear selection"));paging[key]={back,forward,label:pageLabel,selection,clear};filterPanel.append(wrapper,back,forward,pageLabel,clear,selection);
  el.addEventListener("change",()=>changeSelection(key));
  clear.onclick=()=>{if(catalogBusy||reportBusy||catalogToken!==token.value||!pages[key])return;selectedIds[key].clear();setCatalogPage(key,pages[key]);clearReport();updateCatalogControls();message(T("Фильтр сброшен явно.","Filter explicitly cleared."))};
  back.onclick=()=>loadCatalogs(key,-1);forward.onclick=()=>loadCatalogs(key,1);
 }
 filterPanel.append(catalog);panel.insertBefore(filterPanel,load);
 async function loadCatalogs(key=null,direction=0){
  if(controller.signal.aborted||catalogBusy||reportBusy)return;
  const old=key?pages[key]:null;
  if(key&&(!old||catalogToken!==token.value||(direction<0&&old.offset===0)||(direction>0&&(!old.has_more||old.offset+catalogLimit>100000))))return;
  clearReport();catalogRequired=true;if(!key)clearCatalogs();catalogBusy=true;updateCatalogControls();
  catalogRequest=new AbortController();const current=catalogRequest,n=++catalogSeq,abort=()=>current.abort(),timer=setTimeout(abort,15000),credential=token.value;
  controller.signal.addEventListener("abort",abort,{once:true});
  try{
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const keys=key?[key]:Object.keys(dimensions);
   const results=await Promise.all(keys.map(async k=>[k,await provider.catalog({dimension:dimensions[k],start:scope.from,end:end.toISOString().slice(0,10),offset:old?old.offset+direction*catalogLimit:0,page_revision:old?old.page_revision:null,adjacent_page:old,window_revision:catalogWindow,limit:catalogLimit,token:credential,signal:current.signal})]));
   if(controller.signal.aborted||n!==catalogSeq||credential!==token.value)return;
   if(current.signal.aborted)throw Error(T("Время ожидания истекло","Request timed out"));
   const window=results[0][1].window_revision;
   if(!/^[0-9a-f]{64}$/.test(window??"")||results.some(([,page])=>page.window_revision!==window)||(catalogWindow!==null&&window!==catalogWindow))throw Error("Catalog window changed; reload");
   catalogWindow=window;
   for(const [k,page] of results)setCatalogPage(k,page);
   catalogToken=credential;message(T("SQL-справочники загружены. Выберите ID и загрузите отчёт.","SQL catalogs loaded. Select an ID and load the report."));
  }catch(e){current.abort();if(!controller.signal.aborted&&n===catalogSeq){clearCatalogs();message(T("Ошибка справочников: ","Catalog error: ")+e.message)}}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(n===catalogSeq&&!controller.signal.aborted){catalogBusy=false;updateCatalogControls()}}
 }
 catalog.title=T("Повторная загрузка сбрасывает выбранные ID","Reloading resets selected IDs");catalog.onclick=()=>loadCatalogs();
 token.addEventListener("input",()=>{catalogSeq++;catalogRequest?.abort();catalogBusy=false;catalogRequired=false;seq++;request?.abort();reportBusy=false;clearCatalogs();clearReport();message(T("Токен изменён; загрузите отчёт или справочники.","Token changed; load report or catalogs."));updateCatalogControls()});


 function message(s){status.textContent=s;if(statusNode)statusNode.textContent=s}
 async function run(target,reload=false){
  if(controller.signal.aborted||catalogBusy||reportBusy||(catalogRequired&&catalogToken!==token.value)||target>100000)return;if(reload){pageRevision=null;reportPage=null;}request?.abort();request=new AbortController();const current=request,n=++seq,credential=token.value;
  const abort=()=>current.abort();controller.signal.addEventListener("abort",abort,{once:true});const timer=setTimeout(abort,15000);
  reportBusy=true;updateCatalogControls();prev.disabled=next.disabled=true;body.replaceChildren();message(T("Загрузка серверного отчёта…","Loading server report…"));
  try{
   if(scope.channel!=="POLL")throw Error(T("Серверные агрегаты доступны только для POLL","Server aggregates support POLL only"));
   if([scope.product,scope.user,scope.device].some(v=>v!==""&&v!=null))throw Error(T("Сбросьте глобальные демо-фильтры до «Все»; используйте SQL-фильтры ниже.","Reset global fixture filters to All; use SQL filters below."));
   const filters=Object.fromEntries(Object.entries(selectedIds).map(([key,ids])=>{
    const selected=[...ids].sort((a,b)=>a-b);
    return [key,selected.length>1?selected:selected.length?selected[0]:null];
   }));
   if(Object.values(filters).some(v=>v!==null)&&catalogToken!==token.value)throw Error(T("Обновите SQL-справочники","Reload SQL catalogs"));
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const result=await provider.daily({mode:"test_database",dimension,start:scope.from,end:end.toISOString().slice(0,10),offset:target,limit:100,token:credential,signal:current.signal,page_revision:pageRevision,adjacent_page:reportPage,window_revision:catalogWindow,...filters});
   if(controller.signal.aborted||n!==seq||credential!==token.value)return;
   if(current.signal.aborted)throw Error(T("Время ожидания истекло","Request timed out"));
   if(catalogWindow!==null&&result.window_revision!==catalogWindow)throw Error("Report window changed; reload");
   const rows=result.items.map(row=>{const r=make("tr");for(const key of ["slot_day",...OPTIONS[dimension],"generation"])r.append(make("td",row[key]==null?"—":String(row[key])));return r});
   body.replaceChildren(...rows);pageRevision=result.page_revision;reportPage=result;offset=target;message(T("SQL Server (тест) · строк: ","SQL Server (test) · rows: ")+rows.length+" · "+T("смещение ","offset ")+offset);
   prev.disabled=offset===0;next.disabled=!result.has_more||offset+100>100000;
  }catch(e){if(controller.signal.aborted||n!==seq||credential!==token.value)return;clearReport();clearCatalogs();message(T("Сервер недоступен или фильтр не поддерживается: ","Server unavailable or unsupported filter: ")+e.message)}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(n===seq&&!controller.signal.aborted){reportBusy=false;updateCatalogControls()}}
 }
 load.onclick=()=>run(0,true);prev.onclick=()=>run(Math.max(0,offset-100));next.onclick=()=>run(offset+100);
}
export function mountNativePrograms(host,context){return mountNativeReport(host,{...context,dimension:"programs"})}
