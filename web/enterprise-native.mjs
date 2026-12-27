import {createDataProvider} from "./enterprise-provider.mjs";
let active=null;
export function cancelNativeReport(){active?.abort();active=null}
export function mountNativePrograms(host,{scope,lang="ru"}){
 cancelNativeReport();
 const controller=new AbortController();active=controller;
 const en=lang==="en",make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const panel=make("article");panel.className="panel";
 const title=make("h2",en?"Programs — SQL Server test database":"По программам — тестовая БД SQL Server");
 const note=make("p",en?"Daily POLL aggregates, all product IDs. Fixture product/user/device filters do not apply. Missing days are not zero.":"Дневные агрегаты POLL по всем ID ПО. Демо-фильтры ПО, пользователей и компьютеров не применяются. Отсутствие дня не означает ноль.");
 const token=make("input");token.type="password";token.autocomplete="off";token.placeholder=en?"Test token":"Тестовый токен";token.setAttribute("aria-label",token.placeholder);
 const load=make("button",en?"Load":"Загрузить"),prev=make("button","←"),next=make("button","→"),status=make("p"),table=make("table"),head=make("thead"),tr=make("tr"),body=make("tbody");
 for(const label of (en?["UTC day","Product ID","Observations","Users","Peak","Generation"]:["День UTC","ID ПО","Наблюдения","Пользователи","Пик","Поколение"]))tr.append(make("th",label));
 head.append(tr);table.append(head,body);prev.disabled=next.disabled=true;panel.append(title,note,token,load,status,table,prev,next);host.replaceChildren(panel);
 let offset=0,busy=false;const provider=createDataProvider();
 async function run(target){
  if(busy||controller.signal.aborted)return;
  busy=true;load.disabled=prev.disabled=next.disabled=true;body.replaceChildren();status.textContent=en?"Loading…":"Загрузка…";
  const request=new AbortController(),abort=()=>request.abort();controller.signal.addEventListener("abort",abort,{once:true});const timer=setTimeout(abort,15000);
  try{
   const end=new Date(scope.to+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
   const result=await provider.daily({mode:"test_database",start:scope.from,end:end.toISOString().slice(0,10),offset:target,limit:100,token:token.value,signal:request.signal});
   if(controller.signal.aborted)return;
   for(const row of result.items){const r=make("tr");for(const key of ["slot_day","product_id","observations","unique_users","peak_users","generation"])r.append(make("td",String(row[key]??"")));body.append(r)}
   offset=target;prev.disabled=offset===0;next.disabled=!result.has_more;status.textContent=(en?"Test database · rows: ":"Тестовая БД · строк: ")+result.items.length;
  }catch(e){if(!controller.signal.aborted)status.textContent=(en?"Unavailable: ":"Недоступно: ")+e.message}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);busy=false;load.disabled=false}
 }
 load.onclick=()=>run(0);prev.onclick=()=>run(Math.max(0,offset-100));next.onclick=()=>run(offset+100);
}
