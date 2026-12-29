// One owner for the footer. Superseded work cannot overwrite current status.
export function createActivityStatus({status,progress,language=()=>"ru",clock=()=>performance.now(),setTimer=setInterval,clearTimer=clearInterval}){
 let sequence=0,active=null,timer=null;
 const L=(ru,en)=>language()==="en"?en:ru;
 function paint(){
  if(!active)return;const a=active,elapsed=((clock()-a.start)/1000).toFixed(1);
  status.textContent=a.label+(a.total>0?" · "+a.processed.toLocaleString(language())+" / "+a.total.toLocaleString(language()):"")+" · "+elapsed+" s";
  status.setAttribute("aria-busy","true");progress.hidden=false;
  if(a.total>0){progress.max=a.total;progress.value=a.processed}else{progress.removeAttribute("value");progress.max=1}
 }
 function stop(){if(timer!==null){clearTimer(timer);timer=null}active=null;progress.hidden=true;status.removeAttribute("aria-busy")}
 return {begin(label){stop();const id=++sequence;active={id,label,start:clock(),processed:0,total:0};paint();timer=setTimer(paint,200);
  return {update(label,processed,total){if(active?.id!==id)return;active.label=label;active.total=Number.isFinite(total)&&total>0?total:0;active.processed=active.total?Math.min(active.total,Math.max(0,Number(processed)||0)):0;paint()},
   finish(label){if(active?.id!==id)return;const elapsed=((clock()-active.start)/1000).toFixed(2);stop();status.textContent=(label??L("Готово","Ready"))+" · "+elapsed+" s"},
   isCurrent:()=>active?.id===id}
 },cancel(){stop();sequence++},isBusy:()=>active!==null}
}
