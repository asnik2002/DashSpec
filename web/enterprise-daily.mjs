import {createDataProvider} from "./enterprise-provider.mjs";
const provider=createDataProvider();
// Explicit test database report, isolated from all fixture dashboards.
const root=document.getElementById("enterpriseDaily");
if(root){
 const form=root.querySelector("form"),out=root.querySelector("tbody"),status=root.querySelector("output");
 let offset=0,more=false,busy=false;
 const next=root.querySelector("[data-next]"),prev=root.querySelector("[data-prev]");
 async function load(target){
  if(busy)return;
  busy=true;next.disabled=prev.disabled=true;out.replaceChildren();status.textContent="Загрузка тестовой БД…";
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const d=await provider.daily({mode:"test_database",start:form.elements.start.value,end:form.elements.end.value,offset:target,limit:100,token:form.elements.token.value,signal:controller.signal});
   for(const row of d.items){const tr=document.createElement("tr");for(const key of ["slot_day","product_id","observations","unique_users","peak_users","generation"]){const td=document.createElement("td");td.textContent=String(row[key]??"");tr.append(td)}out.append(tr)}
   offset=target;more=d.has_more===true;status.textContent="Тестовая БД · строк: "+d.items.length+" · смещение: "+offset;
  }catch(e){out.replaceChildren();more=false;status.textContent="Данные недоступны · "+e.message}
  finally{clearTimeout(timer);busy=false;prev.disabled=offset===0;next.disabled=!more}
 }
 form.addEventListener("submit",e=>{e.preventDefault();load(0)});
 next.addEventListener("click",()=>load(offset+100));prev.addEventListener("click",()=>load(Math.max(0,offset-100)));
}
