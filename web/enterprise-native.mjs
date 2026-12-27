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
 let offset=0,request=null,seq=0,pageRevision=null;const provider=dataProvider??createDataProvider();
 const selectors={},paging={},pages={},catalog=make("button",T("Загрузить SQL-справочники","Load SQL catalogs")),filterPanel=make("div");
 const dimensions={product_id:"programs",user_id:"users",device_id:"computers"},catalogLimit=1000;
 let catalogWindow=null,catalogToken=null,catalogRequest=null,catalogSeq=0,catalogBusy=false,reportBusy=false;
 function clearReport(){pageRevision=null;offset=0;prev.disabled=next.disabled=true;body.replaceChildren()}
 function updateCatalogControls(){
  const ready=catalogToken===token.value&&!catalogBusy&&!reportBusy;
  catalog.disabled=load.disabled=catalogBusy||reportBusy;
  for(const [key,el] of Object.entries(selectors)){
   const page=pages[key],nav=paging[key];el.disabled=!ready||!page;
   nav.back.disabled=!ready||!page||page.offset===0;
   nav.forward.disabled=!ready||!page||!page.has_more||page.offset+catalogLimit>100000;
  }
 }
 function clearCatalogs(){
  catalogToken=null;catalogWindow=null;
  for(const [key,el] of Object.entries(selectors)){
   delete pages[key];const all=make("option",T("Все","All"));all.value="";el.replaceChildren(all);el.value="";
   paging[key].label.textContent="";
  }
 }
 function setCatalogPage(key,page){
  pages[key]=page;const el=selectors[key],all=make("option",T("Все","All"));all.value="";
  el.replaceChildren(all);for(const item of page.items){const opt=make("option",String(item.id));opt.value=String(item.id);el.append(opt)}el.value="";
  paging[key].label.textContent=T("Смещение ","Offset ")+page.offset+" · "+page.items.length;
 }
 for(const [key,label] of Object.entries({product_id:T("ПО","Product"),user_id:T("Пользователь","User"),device_id:T("Компьютер","Computer")})){
  const wrapper=make("label",label+" "),el=make("select"),all=make("option",T("Все","All"));all.value="";el.append(all);el.disabled=true;el.multiple=true;el.size=4;el.title=T("Ctrl: выбрать несколько ID (до 100), Все — без ограничения","Ctrl: select multiple IDs (up to 100), All = unrestricted");selectors[key]=el;wrapper.append(el);
  const back=make("button","‹"),forward=make("button","›"),pageLabel=make("span");back.type=forward.type="button";
  back.setAttribute("aria-label",label+" · "+T("предыдущая страница","previous page"));forward.setAttribute("aria-label",label+" · "+T("следующая страница","next page"));
  back.disabled=forward.disabled=true;paging[key]={back,forward,label:pageLabel};filterPanel.append(wrapper,back,forward,pageLabel);
  back.onclick=()=>loadCatalogs(key,-1);forward.onclick=()=>loadCatalogs(key,1);
 }
 filterPanel.append(catalog);panel.insertBefore(filterPanel,load);
 async function loadCatalogs(key=null,direction=0){
  if(controller.signal.aborted||catalogBusy||reportBusy)return;
  const old=key?pages[key]:null;
  if(key&&(!old||catalogToken!==token.value||(direction<0&&old.offset===0)||(direction>0&&(!old.has_more||old.offset+catalogLimit>100000))))return;
  clearReport();if(!key)clearCatalogs();catalogBusy=true;updateCatalogControls();
  catalogRequest=new AbortController();const current=catalogRequest,n=++catalogSeq,abort=()=>current.abort(),timer=setTimeout(abort,15000),credential=token.value;
  controller.signal.addEventListener("abort",abort,{once:true});
  try{
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const keys=key?[key]:Object.keys(dimensions);
   const results=await Promise.all(keys.map(async k=>[k,await provider.catalog({dimension:dimensions[k],start:scope.from,end:end.toISOString().slice(0,10),offset:old?old.offset+direction*catalogLimit:0,page_revision:old?old.page_revision:null,window_revision:catalogWindow,limit:catalogLimit,token:credential,signal:current.signal})]));
   if(controller.signal.aborted||current.signal.aborted||n!==catalogSeq||credential!==token.value)return;
   const window=results[0][1].window_revision;
   if(!/^[0-9a-f]{64}$/.test(window??"")||results.some(([,page])=>page.window_revision!==window)||(catalogWindow!==null&&window!==catalogWindow))throw Error("Catalog window changed; reload");
   catalogWindow=window;
   for(const [k,page] of results)setCatalogPage(k,page);
   catalogToken=credential;message(T("SQL-справочники загружены. Выберите ID и загрузите отчёт.","SQL catalogs loaded. Select an ID and load the report."));
  }catch(e){if(!controller.signal.aborted&&n===catalogSeq){clearCatalogs();message(T("Ошибка справочников: ","Catalog error: ")+e.message)}}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(n===catalogSeq&&!controller.signal.aborted){catalogBusy=false;updateCatalogControls()}}
 }
 catalog.onclick=()=>loadCatalogs();
 token.addEventListener("input",()=>{catalogSeq++;catalogRequest?.abort();catalogBusy=false;clearCatalogs();clearReport();request?.abort();updateCatalogControls()});
 for(const el of Object.values(selectors))el.addEventListener("change",()=>{pageRevision=null;prev.disabled=next.disabled=true;body.replaceChildren();message(T("Фильтры изменены. Нажмите «Загрузить».","Filters changed. Click Load."))});

 function message(s){status.textContent=s;if(statusNode)statusNode.textContent=s}
 async function run(target,reload=false){
  if(controller.signal.aborted||catalogBusy||reportBusy)return;if(reload)pageRevision=null;request?.abort();request=new AbortController();const current=request,n=++seq,credential=token.value;
  const abort=()=>current.abort();controller.signal.addEventListener("abort",abort,{once:true});const timer=setTimeout(abort,15000);
  reportBusy=true;updateCatalogControls();prev.disabled=next.disabled=true;message(T("Загрузка серверного отчёта…","Loading server report…"));
  try{
   if(scope.channel!=="POLL")throw Error(T("Серверные агрегаты доступны только для POLL","Server aggregates support POLL only"));
   if([scope.product,scope.user,scope.device].some(v=>v!==""&&v!=null))throw Error(T("Сбросьте глобальные демо-фильтры до «Все»; используйте SQL-фильтры ниже.","Reset global fixture filters to All; use SQL filters below."));
   const filters=Object.fromEntries(Object.entries(selectors).map(([key,el])=>{
    const selected=el.selectedOptions?[...el.selectedOptions].map(o=>o.value).filter(Boolean):el.value?[el.value]:[];
    if(selected.length>100)throw Error(T("Не более 100 ID на измерение","Maximum 100 IDs per dimension"));
    return [key,selected.length>1?selected.map(Number):selected.length?Number(selected[0]):null];
   }));
   if(Object.values(filters).some(v=>v!==null)&&catalogToken!==token.value)throw Error(T("Обновите SQL-справочники","Reload SQL catalogs"));
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const result=await provider.daily({mode:"test_database",dimension,start:scope.from,end:end.toISOString().slice(0,10),offset:target,limit:100,token:credential,signal:current.signal,page_revision:pageRevision,window_revision:catalogWindow,...filters});
   if(controller.signal.aborted||current.signal.aborted||n!==seq||credential!==token.value)return;
   if(catalogWindow!==null&&result.window_revision!==catalogWindow)throw Error("Report window changed; reload");
   const rows=result.items.map(row=>{const r=make("tr");for(const key of ["slot_day",...OPTIONS[dimension],"generation"])r.append(make("td",row[key]==null?"—":String(row[key])));return r});
   body.replaceChildren(...rows);pageRevision=result.page_revision;offset=target;message(T("SQL Server (тест) · строк: ","SQL Server (test) · rows: ")+rows.length+" · "+T("смещение ","offset ")+offset);
   prev.disabled=offset===0;next.disabled=!result.has_more;
  }catch(e){if(controller.signal.aborted||n!==seq)return;clearReport();clearCatalogs();message(T("Сервер недоступен или фильтр не поддерживается: ","Server unavailable or unsupported filter: ")+e.message)}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(n===seq&&!controller.signal.aborted){reportBusy=false;updateCatalogControls()}}
 }
 load.onclick=()=>run(0,true);prev.onclick=()=>run(Math.max(0,offset-100));next.onclick=()=>run(offset+100);
}
export function mountNativePrograms(host,context){return mountNativeReport(host,{...context,dimension:"programs"})}
