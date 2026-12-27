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
 let offset=0,request=null,seq=0;const provider=createDataProvider();
 function message(s){status.textContent=s;if(statusNode)statusNode.textContent=s}
 async function run(target){
  if(controller.signal.aborted)return;request?.abort();request=new AbortController();const current=request,n=++seq;
  const abort=()=>current.abort();controller.signal.addEventListener("abort",abort,{once:true});const timer=setTimeout(abort,15000);
  load.disabled=prev.disabled=next.disabled=true;message(T("Загрузка серверного отчёта…","Loading server report…"));
  try{
   if(scope.channel!=="POLL")throw Error(T("Серверные агрегаты доступны только для POLL","Server aggregates support POLL only"));
   const filters={product_id:scope.product,user_id:scope.user,device_id:scope.device};
   // Fixture selector values are never authoritative SQL Server identities.
   // Require clearing demo filters until native catalog options are provided.
   const activeFilter={programs:"product_id",users:"user_id",computers:"device_id"}[dimension];
   // The existing global dropdowns are fixture-only, not SQL identity catalogs.
   // Reject selected fixture IDs rather than accidentally querying unrelated real IDs.
   if(filters[activeFilter]!==""&&filters[activeFilter]!=null)
    throw Error(T("Фильтр выбран из демо-справочника. Сбросьте его до «Все»: серверные справочники ещё не подключены.","Filter comes from the demo catalog. Reset to All; SQL catalogs are not connected yet."));
   if(Object.entries(filters).some(([key,value])=>value!==""&&value!=null&&key!==activeFilter))
    throw Error(T("Несовместимый фильтр другого измерения. Выберите «Все».","Unsupported cross-dimension filter. Select All."));

   for(const [key,val] of Object.entries(filters)){
    if(val===""||val==null){filters[key]=null;continue;}
    if(!/^[1-9]\d*$/.test(String(val)))throw Error(T("Выбран демо-идентификатор; выберите «Все» или ID из SQL Server","Fixture ID selected; choose All or SQL Server ID"));
    filters[key]=Number(val);
   }
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const result=await provider.daily({mode:"test_database",dimension,start:scope.from,end:end.toISOString().slice(0,10),offset:target,limit:100,token:token.value,signal:current.signal,...filters});
   if(controller.signal.aborted||n!==seq)return;
   const rows=result.items.map(row=>{const r=make("tr");for(const key of ["slot_day",...OPTIONS[dimension],"generation"])r.append(make("td",row[key]==null?"—":String(row[key])));return r});
   body.replaceChildren(...rows);offset=target;message(T("SQL Server (тест) · строк: ","SQL Server (test) · rows: ")+rows.length+" · "+T("смещение ","offset ")+offset);
   prev.disabled=offset===0;next.disabled=!result.has_more;
  }catch(e){if(controller.signal.aborted||n!==seq)return;body.replaceChildren();message(T("Сервер недоступен или фильтр не поддерживается: ","Server unavailable or unsupported filter: ")+e.message)}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);if(n===seq&&!controller.signal.aborted){load.disabled=false}}
 }
 load.onclick=()=>run(0);prev.onclick=()=>run(Math.max(0,offset-100));next.onclick=()=>run(offset+100);
}
export function mountNativePrograms(host,context){return mountNativeReport(host,{...context,dimension:"programs"})}
