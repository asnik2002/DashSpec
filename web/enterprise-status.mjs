// Same-origin diagnostic only; never changes the fixture report mode.
const status=document.getElementById("enterpriseConnection");
const button=document.getElementById("enterpriseCheck");
const settingsStatus=document.getElementById("enterpriseSettingsStatus");
function publish(message){status.textContent=message;if(settingsStatus)settingsStatus.textContent=message}
const profileNode=document.getElementById("savedProfileStatus");
function showProfile(profile){
 if(!profileNode)return;
 const en=document.documentElement.lang==="en",L=(ru,enText)=>en?enText:ru;
 // No names, identifiers or server-provided free text are rendered.
 const valid=profile&&["PASS","BLOCKED","NOT RUN"].includes(profile.status)&&Number.isInteger(profile.revision)
   &&(profile.status==="PASS"?profile.revision>=1&&profile.revision<=100:profile.revision===0)
   &&["programs","utilities"].every(d=>typeof profile.sources?.[d]?.mapping_configured==="boolean"&&typeof profile.sources?.[d]?.odbc_configured==="boolean"&&profile.sources[d].mapping_configured===(profile.status==="PASS"));
 if(!valid){profileNode.textContent=L("Состояние сохранённого профиля недоступно.","Saved profile status unavailable.");return}
 const heading=profile.status==="PASS"?L("Карта сохранена, версия ","Mapping saved, revision ")+profile.revision:profile.status==="BLOCKED"?L("Профиль повреждён или недоступен","Profile invalid or inaccessible"):L("Карта не сохранена","Mapping not saved");
 const sources=["programs","utilities"].map(d=>(d==="programs"?L("ПО","Programs"):L("Утилиты","Utilities"))+": ODBC "+(profile.sources[d].odbc_configured?L("задан","configured"):L("не задан","not configured")));
 profileNode.textContent=[heading,...sources,L("Доступ к SQL не проверен","SQL access not verified")].join(" · ");
}

async function check(){
 if(!status||!button)return;
 button.disabled=true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const response=await fetch("/api/v1/enterprise/health",{signal:controller.signal,cache:"no-store",credentials:"same-origin",redirect:"error"});
  if(!response.ok)throw Error("HTTP");
  const data=await response.json();
  if(data.production_enabled!==false||!["connected_test","unavailable","not_connected"].includes(data.sql_server))throw Error("contract");
  showProfile(data.local_mapping);
  publish("API: OK · SQL Server: "+(document.documentElement.lang==="en"?(data.sql_server==="connected_test"?"test DB":"not connected"):(data.sql_server==="connected_test"?"тестовая БД":"не подключён")));
 }catch{showProfile(null);publish(document.documentElement.lang==="en"?"API: unavailable":"API: недоступен")}
 finally{clearTimeout(timer);button.disabled=false}
}
button?.addEventListener("click",check);
