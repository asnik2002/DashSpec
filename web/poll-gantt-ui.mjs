import {prepareGanttDay,pageGanttDay,ganttCsv} from "./poll-gantt.mjs";
import {addFullscreenButton} from "./chart-fullscreen.mjs";
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const time=t=>t.slice(11,19);
export function renderPollGantt(host,sessions,days,lang,onFilter,style={}){
 const L=(ru,en)=>lang==="en"?en:ru;
 const panel=el("section",undefined,"poll-gantt"),head=el("h3",L("Gantt · расчётные сеансы POLL","Gantt · estimated POLL sessions"));panel.append(head);addFullscreenButton(panel,lang,head);
 
 const toolbar=el("div",undefined,"report-toolbar"),date=el("select"),prev=el("button",L("Назад","Previous")),next=el("button",L("Далее","Next")),pagePrev=el("button",L("Пред. стр.","Prev. page")),pageNext=el("button",L("След. стр.","Next page")),status=el("span"),body=el("div",undefined,"gantt-scroll");
 date.setAttribute("aria-label",L("Дата диаграммы Gantt","Gantt date"));for(const d of days){const option=el("option",d);option.value=d;date.append(option)}
 const latest=sessions.reduce((v,s)=>s.end>v?s.end:v,"");date.value=latest?new Date(Date.parse(latest)-1).toISOString().slice(0,10):days.at(-1);
 if(!days.includes(date.value))date.value=days.at(-1);
 const dateLabel=el("label",L("Дата UTC","UTC date"));dateLabel.append(date);prev.title=L("Предыдущий день","Previous day");next.title=L("Следующий день","Next day");pagePrev.title=L("Предыдущая страница связок","Previous identity page");pageNext.title=L("Следующая страница связок","Next identity page");const csv=el("button",L("CSV · весь день","CSV · full day"));csv.type="button";toolbar.append(dateLabel,prev,next,pagePrev,pageNext,csv,status);panel.append(toolbar,body);host.append(panel);
 body.style.maxHeight=(style.height||380)+"px";let page=0,prepared=null;
 const zoom=el("select"),offset=el("input");zoom.setAttribute("aria-label",L("Масштаб времени","Time zoom"));offset.type="range";offset.min="0";offset.step="5";offset.value="0";offset.setAttribute("aria-label",L("Начало видимого интервала UTC","Visible interval start UTC"));
 for(const n of [1440,720,360,180,60,30,15,5]){const o=el("option",n>=60?(n/60)+" "+L("ч","h"):n+" "+L("мин","min"));o.value=String(n);zoom.append(o)}toolbar.insertBefore(zoom,status);toolbar.insertBefore(offset,status);
 const updateZoom=()=>{offset.max=String(1440-Number(zoom.value));offset.value=String(Math.min(Number(offset.value),Number(offset.max)));offset.disabled=Number(zoom.value)===1440;draw()};zoom.onchange=updateZoom;offset.oninput=draw;offset.max="0";offset.disabled=true;
 csv.onclick=()=>{if(!prepared)return;const url=URL.createObjectURL(new Blob([ganttCsv(prepared)],{type:"text/csv;charset=utf-8"}));const a=el("a");a.href=url;a.download="DashSpec-POLL-"+prepared.date+".csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 function draw(){
  if(!prepared||prepared.date!==date.value)prepared=prepareGanttDay(sessions,date.value);
  csv.disabled=prepared.intervals===0;
  const m=pageGanttDay(prepared,{page,size:style.pageSize||25});page=m.index;body.replaceChildren();
  const dayIndex=days.indexOf(date.value);prev.disabled=dayIndex<=0;next.disabled=dayIndex<0||dayIndex>=days.length-1;pagePrev.disabled=page===0;pageNext.disabled=page>=m.pages-1;status.textContent=L("Страница ","Page ")+(page+1)+"/"+m.pages+" · "+m.totalLanes+" "+L("связок, ","identities, ")+m.intervals+" "+L("интервалов","intervals");
  if(!m.lanes.length){body.append(el("p",L("Нет положительных интервалов; отсутствие данных не доказывает простой.","No positive intervals; missing data does not prove inactivity.")));return}
  const expanded=panel.classList.contains("chart-expanded"),span=Number(zoom.value),origin=Number(offset.value),tickCount=span===1440?(expanded?49:25):Math.min(13,Math.floor(span/5)+1);const grid=el("div",undefined,"gantt-grid");grid.style.fontSize=(style.fontSize||12)+"px";
  const axis=el("div",undefined,"gantt-axis"),title=el("span",L("ПО · пользователь · ПК","Software · user · device"));axis.append(title);const ticks=el("div",undefined,"gantt-ticks");for(let n=0;n<tickCount;n++){const minute=Math.round(origin+n*span/(tickCount-1)),h=minute/60,label=String(Math.floor(h)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");ticks.append(el("span",label,"gantt-tick"+(h%4===0?" gantt-tick-major":"")))}ticks.style.gridTemplateColumns=`repeat(${tickCount},minmax(0,1fr))`;axis.append(ticks);if(style.showAxes!==false)grid.append(axis);
  for(const lane of m.lanes){const row=el("div",undefined,"gantt-row"),name=el("button",lane.product+" · "+lane.user+" · "+lane.device,"gantt-name");name.title=L("Фильтр по связке","Filter identity");name.onclick=()=>onFilter({product:lane.product,user:lane.user,device:lane.device,from:date.value,to:date.value});const track=el("div",undefined,"gantt-track");if(style.showGrid===false)track.style.background="none";
   for(const s of lane.intervals){const lo=Math.max(origin,s.left*14.4),hi=Math.min(origin+span,(s.left+s.width)*14.4);if(hi-lo<1e-8)continue;const bar=el("span",undefined,"gantt-interval"+(s.preliminary?" gantt-preliminary":""));bar.style.left=(lo-origin)/span*100+"%";bar.style.width=(hi-lo)/span*100+"%";bar.style.backgroundColor=style.color||"#39b7bd";bar.title=lane.product+" · ("+time(s.start)+"–"+(s.end.slice(0,10)!==date.value?"24:00":time(s.end))+"] UTC · "+s.minutes+" "+L("мин","min")+(s.preliminary?" · "+L("предварительно","provisional"):"")+(s.clippedStart||s.clippedEnd?" · "+L("обрезан границей дня","clipped at day boundary"):"");bar.setAttribute("aria-label",bar.title);bar.setAttribute("tabindex","0");if(style.showValues&&s.width>=4)bar.textContent=String(s.minutes);track.append(bar)}
   row.append(name,track);grid.append(row)}body.append(grid);
 }
 panel.addEventListener("dashspec-fullscreen",draw);const moveDay=delta=>{const i=days.indexOf(date.value)+delta;if(i>=0&&i<days.length){date.value=days[i];page=0;draw()}};prev.onclick=()=>moveDay(-1);next.onclick=()=>moveDay(1);pagePrev.onclick=()=>{if(!pagePrev.disabled){page--;draw()}};pageNext.onclick=()=>{if(!pageNext.disabled){page++;draw()}};date.onchange=()=>{page=0;draw()};if(style.showLegend!==false)panel.append(el("small",L("Штриховка: предварительная оценка · подписи: минуты","Hatching: provisional estimate · labels: minutes")));draw();return panel;
}
