// Same-origin diagnostic only; never changes the fixture report mode.
const status=document.getElementById("enterpriseConnection");
const button=document.getElementById("enterpriseCheck");
const settingsStatus=document.getElementById("enterpriseSettingsStatus");
function publish(message){status.textContent=message;if(settingsStatus)settingsStatus.textContent=message}

async function check(){
 if(!status||!button)return;
 button.disabled=true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const response=await fetch("/api/v1/enterprise/health",{signal:controller.signal,cache:"no-store",credentials:"same-origin",redirect:"error"});
  if(!response.ok)throw Error("HTTP");
  const data=await response.json();
  if(data.production_enabled!==false||!["connected_test","unavailable","not_connected"].includes(data.sql_server))throw Error("contract");
  publish("API: OK · SQL Server: "+(document.documentElement.lang==="en"?(data.sql_server==="connected_test"?"test DB":"not connected"):(data.sql_server==="connected_test"?"тестовая БД":"не подключён")));
 }catch{publish(document.documentElement.lang==="en"?"API: unavailable":"API: недоступен")}
 finally{clearTimeout(timer);button.disabled=false}
}
button?.addEventListener("click",check);
