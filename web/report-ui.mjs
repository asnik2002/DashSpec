// Render reports with local DOM/Canvas only; no external libraries.
import {buildReport,zoomRange,brushedRange,reportTrendSeries} from "./report-model.mjs";
import {defaultReportPage,validateReportPage,moveReportWidget,dropReportWidget,reportTypes} from "./report-settings.mjs";
const dict={
ru:{provisionalCount:"Предварительные наблюдения",observations:"Наблюдения",known:"Известные",products:"Программы",users:"Пользователи",computers:"Компьютеры",mean:"Среднее известных",peak:"Пик наблюдения",trend:"Динамика среднего",ranking:"Рейтинг по среднему",heat:"Тепловая карта активности",quality:"Полнота данных",distribution:"Распределение значений",sourceQuality:"Состояние источников — раздельно",channel:"Канал",unit:"Единица",table:"Детализация по группам",group:"Группа",count:"Наблюдения",missing:"Нет данных",prelim:"Известные, предварительные",closed:"Известные, закрытые",unknown:"Неизвестные",zoom:"Колесо — масштаб; протяните мышью — выделить период",reset:"Сброс масштаба",in:"Приблизить",out:"Отдалить",sample:"Один 5-минутный снимок в день на выбранную область; значения не являются дневными суммами, длительностью работы или ёмкостью лицензий.",top:"Первые 12 групп по среднему",value:"Значение",date:"Дата UTC",empty:"Нет наблюдений",click:"Нажмите на группу или ячейку для фильтрации"},
en:{provisionalCount:"Provisional observations",observations:"Observations",known:"Known",products:"Software",users:"Users",computers:"Computers",mean:"Mean of known",peak:"Peak observation",trend:"Mean trend",ranking:"Ranking by mean",heat:"Activity heatmap",quality:"Data completeness",distribution:"Value distribution",sourceQuality:"Source status — separately",channel:"Channel",unit:"Unit",table:"Grouped details",group:"Group",count:"Observations",missing:"No data",prelim:"Known, provisional",closed:"Known, closed",unknown:"Unknown",zoom:"Wheel to zoom; drag to select a period",reset:"Reset zoom",in:"Zoom in",out:"Zoom out",sample:"One five-minute snapshot per day per selected scope; not daily totals, runtime or license capacity.",top:"Top 12 groups by mean",value:"Value",date:"UTC date",empty:"No observations",click:"Click a group or cell to filter"}
};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const fmt=n=>n===null||n===undefined?"—":Number(n.toFixed(2)).toLocaleString();
let key="",range=null;
const openSettings=new Set();
export function resetReportZoom(){key="";range=null}
export function renderReport(container,data,filters,view,lang,onFilter,settings,pageConfig=defaultReportPage(view),onConfig=null,session=null){
  const config=validateReportPage(pageConfig,view);
  const words=lang==="en"?{layout:"Report layout and widgets",show:"Show",wide:"Full width",type:"Type",color:"Color",font:"Font, px",height:"Height, px",x:"X caption",y:"Y caption",note:"Comment",up:"Move up",down:"Move down",reset:"Reset page layout",line:"Line","multi-line":"Multi-series lines",area:"Area",column:"Columns",bar:"Bars",dot:"Dots",donut:"Donut",pie:"Pie",heatmap:"Heatmap",table:"Table"}:{layout:"Настройки отчёта и виджетов",show:"Показывать",wide:"На всю ширину",type:"Вид",color:"Цвет",font:"Шрифт, px",height:"Высота, px",x:"Подпись X",y:"Подпись Y",note:"Комментарий",up:"Выше",down:"Ниже",reset:"Сброс настроек страницы",line:"Линия","multi-line":"Несколько рядов",area:"Область",column:"Столбцы",bar:"Полосы",dot:"Точки",donut:"Кольцо",pie:"Круг",heatmap:"Тепловая карта",table:"Таблица"};
  const labels=id=>words[id]??id;
  const t=k=>dict[lang]?.[k]??dict.ru[k]??k,base=buildReport(data,filters,view),k=JSON.stringify(filters);
  if(key!==k||!range){key=k;range=[0,base.days.length-1]}
  const f={...filters,from:base.days[range[0]],to:base.days[range[1]]},m=range[0]===0&&range[1]===base.days.length-1?base:buildReport(data,f,view);
  const redraw=next=>{range=next;renderReport(container,data,filters,view,lang,onFilter,settings,config,onConfig,session)};
  container.replaceChildren();
  const kpis=el("div",undefined,"report-kpis");
  for(const [k,v] of [["observations",m.rows],["products",m.unique.products],["users",m.unique.users],["computers",m.unique.computers],["mean",m.total.mean],["peak",m.total.peak],["provisionalCount",m.total.provisional]]){
    const a=el("article",undefined,"panel report-kpi");a.append(el("span",t(k)),el("strong",fmt(v)));kpis.append(a);
  }
  container.append(kpis,el("p",t("sample")+" · "+m.unit,"report-note"));
  if(session&&session.draft){const banner=el("p",lang==="en"?"Report profile preview — changes are not saved":"Предпросмотр профиля отчётов — изменения не сохранены","report-draft");banner.setAttribute("role","status");container.append(banner)}
  if(onConfig){
    const details=el("details",undefined,"report-config");details.open=openSettings.has(view);
    details.addEventListener("toggle",()=>{if(details.open)openSettings.add(view);else openSettings.delete(view)});
    details.append(el("summary",labels("layout")));
    if(session){
      const en=lang==="en",bar=el("div",undefined,"report-toolbar");
      const status=el("strong",(session.draft?(en?"Preview — not saved":"Предпросмотр — не сохранён"):(en?"Published":"Опубликовано"))+" · v"+session.version);
      status.setAttribute("role","status");bar.append(status);
      const button=(name,fn,disabled=false)=>{const b=el("button",name);b.disabled=disabled;b.onclick=()=>{openSettings.add(view);fn()};bar.append(b)};
      button(en?"Publish changes":"Опубликовать изменения",session.publish,!session.draft);
      button(en?"Discard draft":"Отменить черновик",session.discard,!session.draft);
      const l=el("label",en?"Revision":"Версия"),select=el("select");
      for(const v of session.versions){const o=el("option","v"+v);o.value=String(v);select.append(o)}
      select.value=String(session.version);l.append(select);bar.append(l);
      button(en?"Preview revision":"Предпросмотр версии",()=>session.restore(Number(select.value)));
      button(en?"Export profile":"Экспорт профиля",session.export,session.draft);
      const file=el("input");file.type="file";file.accept=".json,application/json";file.hidden=true;
      file.onchange=()=>{const f=file.files?.[0];file.value="";if(f)session.import(f)};
      button(en?"Import profile":"Импорт профиля",()=>file.click());bar.append(file);details.append(bar);
    }

    const update=next=>{openSettings.add(view);onConfig(next)};
    const reset=el("button",labels("reset"));reset.onclick=()=>update(defaultReportPage(view));details.append(reset);
    const cards=el("div",undefined,"report-config-grid");let dragged=null;
    for(const id of config.order){
      const w=config.widgets[id],card=el("fieldset",undefined,"report-config-card");const legend=el("legend",t(id)),handle=el("span","↕","report-drag-handle");
      handle.draggable=true;handle.title=lang==="ru"?"Перетащите для изменения порядка":"Drag to reorder";
      handle.addEventListener("dragstart",e=>{dragged=id;e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move"});
      handle.addEventListener("dragend",()=>{dragged=null});
      card.addEventListener("dragover",e=>{if(dragged)e.preventDefault()});
      card.addEventListener("drop",e=>{if(!dragged)return;e.preventDefault();const from=dragged;dragged=null;update(dropReportWidget(config,view,from,id))});
      legend.append(handle);card.append(legend);
      const patch=(k,v)=>{const next=validateReportPage(config,view);next.widgets[id][k]=v;update(next)};
      const input=(key,caption,type,min,max,step)=>{
        const l=el("label",labels(caption)),i=el("input");i.type=type;
        if(type==="checkbox")i.checked=w[key];else i.value=w[key];
        if(min!==undefined){i.min=min;i.max=max;i.step=step}
        if(type==="text")i.maxLength=key==="annotation"?240:80;
        i.disabled=key==="visible"&&["trend","quality","sourceQuality"].includes(id);
        i.onchange=()=>patch(key,type==="checkbox"?i.checked:type==="number"?Number(i.value):i.value);l.append(i);card.append(l)
      };
      input("visible","show","checkbox");input("wide","wide","checkbox");
      if(reportTypes[id].length>1){const l=el("label",labels("type")),select=el("select");for(const type of reportTypes[id]){const o=el("option",labels(type));o.value=type;select.append(o)}select.value=w.type;select.onchange=()=>patch("type",select.value);l.append(select);card.append(l)}
      if(["trend","ranking","heat","distribution"].includes(id))input("color","color","color");
      input("fontSize","font","number",10,24,1);input("height","height","number",160,720,20);
      if(["trend","distribution"].includes(id)){input("xLabel","x","text");input("yLabel","y","text")}
      input("annotation","note","text");
      const actions=el("div",undefined,"report-toolbar");for(const [offset,caption] of [[-1,"up"],[1,"down"]]){const b=el("button",labels(caption));b.disabled=config.order.indexOf(id)+offset<0||config.order.indexOf(id)+offset>=config.order.length;b.onclick=()=>update(moveReportWidget(config,view,id,offset));actions.append(b)}
      card.append(actions);cards.append(card);
    }
    details.append(cards);container.append(details);
  }
  const grid=el("div",undefined,"report-grid");container.append(grid);
  const panels=new Map();
  for(const id of config.order){
    const w=config.widgets[id],p=el("article",undefined,"panel report-panel report-"+id+(w.wide?" report-wide":""));
    p.setAttribute("data-widget",id);
    if(config.widgets[id].visible)grid.append(p);
    panels.set(id,p);
  }
  function panel(id,title){
    const w=config.widgets[id],p=panels.get(id);
    p.style.fontSize=w.fontSize+"px";p.style.setProperty?.("--widget-font",w.fontSize+"px");p.style.setProperty?.("--widget-height",w.height+"px");
    p.append(el("h2",title));if(w.annotation)p.append(el("p",w.annotation,"report-note"));return p
  }
  function canvas(p,name,id){
    const {height,fontSize,color}=config.widgets[id];
    const c=el("canvas",undefined,"report-canvas");c.style.height=height+"px";c.setAttribute("role","img");c.setAttribute("aria-label",name);p.append(c);
    const width=Math.max(240,Math.floor(c.clientWidth)),dpr=window.devicePixelRatio||1;c.width=width*dpr;c.height=height*dpr;
    const ctx=c.getContext("2d");ctx.scale(dpr,dpr);
    const css=getComputedStyle(document.documentElement);ctx.font=fontSize+"px system-ui";return {c,ctx,width,height,fg:css.getPropertyValue("--muted").trim(),line:css.getPropertyValue("--line").trim(),accent:color};
  }
  const trend=panel("trend",t("trend")+" · "+m.unit),toolbar=el("div",undefined,"report-toolbar"),rangeText=el("span",f.from+" — "+f.to,"report-range");
  toolbar.append(rangeText);
  for(const [label,action] of [["in",()=>redraw(zoomRange(base.days.length,range,.5,1))],["out",()=>redraw(zoomRange(base.days.length,range,.5,-1))],["reset",()=>redraw([0,base.days.length-1])]]){const b=el("button",t(label));b.onclick=action;toolbar.append(b)}
  trend.append(toolbar);const a=canvas(trend,t("trend"),"trend"),{c,ctx,width:w,height:h,fg,line,accent}=a;
  const trendStyle=config.widgets.trend,multiple=trendStyle.type==="multi-line",series=multiple?reportTrendSeries(base,range):[];
  const colors=[accent,"#e6a04c","#8b83e4","#58a778"];
  const left=48,right=w-15,top=22,bottom=h-45,plotW=right-left,plotH=bottom-top,peak=Math.max(1,...(multiple?series.flatMap(s=>s.points):m.trend).map(x=>x.mean??0)),x=i=>left+plotW*(m.trend.length===1?.5:i/(m.trend.length-1)),y=v=>bottom-plotH*v/peak;
  ctx.fillStyle=fg;ctx.strokeStyle=line;for(let i=0;i<=4;i++){let yy=bottom-plotH*i/4;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(fmt(peak*i/4),2,yy+4)}
  ctx.strokeStyle=accent;ctx.lineWidth=2;
  if(multiple){
    for(const [j,s] of series.entries()){
      ctx.strokeStyle=colors[j];ctx.fillStyle=colors[j];let started=false;ctx.beginPath();
      s.points.forEach((d,i)=>{if(d.mean===null){started=false;return}if(started)ctx.lineTo(x(i),y(d.mean));else ctx.moveTo(x(i),y(d.mean));started=true});ctx.stroke();
      s.points.forEach((d,i)=>{if(d.mean!==null){ctx.beginPath();ctx.arc(x(i),y(d.mean),d.provisional?4:2.5,0,Math.PI*2);if(d.provisional)ctx.stroke();else ctx.fill()}});
    }
  }else if(trendStyle.type==="column"){
    const bw=Math.min(32,plotW/Math.max(1,m.trend.length)*.65);
    m.trend.forEach((d,i)=>{if(d.mean!==null){ctx.fillStyle=d.provisional?"#eab35b":accent;const xx=Math.max(left,Math.min(right-bw,x(i)-bw/2));ctx.fillRect(xx,y(d.mean),bw,Math.max(1,bottom-y(d.mean)))}});
  }else{
    let segment=[];
    const flush=()=>{if(!segment.length)return;ctx.beginPath();segment.forEach(([xx,yy],i)=>i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy));ctx.stroke();
      if(trendStyle.type==="area"){ctx.lineTo(segment.at(-1)[0],bottom);ctx.lineTo(segment[0][0],bottom);ctx.closePath();ctx.fillStyle=accent+"44";ctx.fill()}segment=[]};
    m.trend.forEach((d,i)=>{if(d.mean===null)flush();else segment.push([x(i),y(d.mean)])});flush()
  }
  ctx.fillStyle=fg;ctx.fillText(trendStyle.yLabel||m.unit,left,12);ctx.fillText(trendStyle.xLabel||t("date"),left,h-4);
  m.trend.forEach((d,i)=>{if(d.mean!==null&&!multiple&&trendStyle.type!=="column"){ctx.beginPath();ctx.arc(x(i),y(d.mean),2.6,0,Math.PI*2);ctx.fillStyle=d.provisional?"#eab35b":accent;ctx.fill()}if(i%Math.max(1,Math.ceil(m.trend.length/7))===0||i===m.trend.length-1){ctx.fillStyle=fg;ctx.fillText(d.date.slice(5),Math.min(right-28,x(i)-12),bottom+16)}});
  const selection=el("div",undefined,"report-brush");selection.hidden=true;const holder=el("div",undefined,"report-plot");c.replaceWith(holder);holder.append(c,selection);
  let drag=null;const fraction=e=>Math.max(0,Math.min(1,(e.clientX-c.getBoundingClientRect().left-left)/plotW));
  c.tabIndex=0;c.style.touchAction="none";
  c.addEventListener("wheel",e=>{e.preventDefault();if(e.deltaY!==0)redraw(zoomRange(base.days.length,range,fraction(e),e.deltaY<0?1:-1))},{passive:false});
  c.addEventListener("pointerdown",e=>{if(e.button!==0)return;drag={fraction:fraction(e),x:e.clientX};selection.hidden=false;selection.style.left=(left+plotW*drag.fraction)+"px";selection.style.width="0px";c.setPointerCapture(e.pointerId)});
  c.addEventListener("pointerup",e=>{if(!drag)return;const start=drag;drag=null;selection.hidden=true;if(Math.abs(e.clientX-start.x)>6)redraw(brushedRange(range,start.fraction,fraction(e)))});
  c.addEventListener("pointercancel",()=>{drag=null;selection.hidden=true});
  c.addEventListener("pointermove",e=>{if(drag){const a=drag.fraction,b=fraction(e);selection.style.left=(left+plotW*Math.min(a,b))+"px";selection.style.width=(plotW*Math.abs(a-b))+"px"}const d=m.trend[Math.round(fraction(e)*(m.trend.length-1))];c.title=multiple?d.date+" · "+series.map(s=>{const p=s.points[Math.round(fraction(e)*(m.trend.length-1))];return s.name+": "+fmt(p.mean)+" ("+p.known+"/"+p.count+")"+(p.provisional?" ◇":"")}).join(" · "):d.date+": "+fmt(d.mean)+" · "+t("known")+" "+d.known+"/"+d.count});
  c.addEventListener("keydown",e=>{if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();redraw(zoomRange(base.days.length,range,.5,e.key==="-"?-1:1))}else if(e.key==="Escape")redraw([0,base.days.length-1])});
  trend.append(el("small",t("zoom")));
  const filterKey={product_id:"product",user_id:"user",device_id:"device"}[m.dimension];
  if(multiple){
    const legend=el("div",undefined,"report-toolbar");series.forEach((s,i)=>{
      const b=el("button",s.name,"report-series");b.style.borderColor=colors[i];b.setAttribute("aria-label",s.name+" · "+t("click"));b.onclick=()=>onFilter({[filterKey]:s.name,from:f.from,to:f.to});legend.append(b)
    });trend.append(legend,el("small",lang==="en"?"Top 4 groups in the original filtered range, mean of known samples, no summed sources; open marker = provisional.":"4 группы с наибольшим средним в исходном фильтре; среднее известных, без суммирования источников; полый маркер — предварительность."));
  }
  const rank=panel("ranking",t("ranking")+" · "+m.unit),rankList=el("div",undefined,"rank-list"),max=Math.max(1,...m.groups.map(g=>g.mean??0));
  for(const g of m.groups.slice(0,10)){
    const b=el("button",undefined,"rank-row");b.append(el("span",g.name,"rank-label"));const track=el("span",undefined,"rank-track"),bar=el("span",undefined,"rank-bar");bar.style.width=((g.mean??0)/max*100)+"%";bar.style.background=config.widgets.ranking.color;if(config.widgets.ranking.type==="dot"){bar.classList.add("rank-dot");bar.style.left="calc("+((g.mean??0)/max*100)+"% + "+(4-8*(g.mean??0)/max)+"px)";bar.style.width="8px"}if(g.mean!==null)track.append(bar);b.append(track,el("strong",fmt(g.mean)));b.title=g.name+" · "+t("provisionalCount")+": "+g.provisional;b.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});rankList.append(b);
  }
  if(!m.groups.length)rankList.append(el("p",t("empty")));rank.append(rankList,el("small",t("click")+" · "+t("provisionalCount")+": "+m.total.provisional));
  const heat=panel("heat",t("heat")),scroll=el("div",undefined,"heat-scroll"),table=el("table",undefined,"report-matrix"),thead=el("thead"),hr=el("tr");hr.append(el("th",t("group")));
  for(const d of m.days){const th=el("th",d.slice(5));th.title=d;hr.append(th)}thead.append(hr);table.append(thead);
  const body=el("tbody"),heatMax=Math.max(1,...m.matrix.flatMap(g=>g.cells.map(c=>c.mean??0)));
  for(const g of m.matrix){const r=el("tr"),th=el("th",g.name);r.append(th);g.cells.forEach((v,i)=>{const td=el("td"),b=el("button",v.mean===null?"·":fmt(v.mean),"heat-cell");if(v.mean!==null){b.style.backgroundColor=config.widgets.heat.color+Math.round(45+210*v.mean/heatMax).toString(16).padStart(2,"0");if(v.mean/heatMax>.6)b.style.color="#10252d"}else b.classList.add("heat-missing");if(v.provisional)b.classList.add("heat-preliminary");
    b.title=g.name+" · "+m.days[i]+" · "+fmt(v.mean)+" · "+t("known")+" "+v.known+"/"+v.count+(v.provisional?" · "+t("provisionalCount")+": "+v.provisional:"");b.setAttribute("aria-label",b.title);b.disabled=!v.count;b.onclick=()=>onFilter({[filterKey]:g.name,from:m.days[i],to:m.days[i]});td.append(b);r.append(td)});body.append(r)}
  table.append(body);scroll.append(table);heat.append(scroll,el("small",t("top")+" · "+t("click")+" · "+t("missing")+": ·"+" · "+t("provisionalCount")+": ◇"));
  const quality=panel("quality",t("quality")),q=canvas(quality,t("quality"),"quality"),parts=[[m.quality.knownClosed,"#38b9ba",t("closed")],[m.quality.knownPrelim,"#eab35b",t("prelim")],[m.quality.unknown,"#657487",t("unknown")]];
  let start=-Math.PI/2;const radius=Math.min(q.width/3,q.height/2-10,74),cx=q.width/2,cy=q.height/2;
  for(const [v,color] of parts){const end=start+2*Math.PI*v/Math.max(1,m.rows);q.ctx.beginPath();q.ctx.arc(cx,cy,radius,start,end);if(config.widgets.quality.type==="donut")q.ctx.arc(cx,cy,radius*.64,end,start,true);else q.ctx.lineTo(cx,cy);q.ctx.closePath();q.ctx.fillStyle=color;q.ctx.fill();start=end}
  q.ctx.fillStyle=q.fg;q.ctx.textAlign="center";q.ctx.font="bold 18px system-ui";if(config.widgets.quality.type==="donut")q.ctx.fillText(fmt(m.rows),cx,cy+5);q.ctx.textAlign="start";
  for(const [v,color,label] of parts){const legend=el("div",undefined,"quality-legend"),swatch=el("span",undefined,"quality-dot");swatch.style.background=color;legend.append(swatch,el("span",label),el("strong",fmt(v)));quality.append(legend)}
  const dist=panel("distribution",t("distribution")+" · "+m.unit),counts=new Map();for(const v of m.values)counts.set(v,(counts.get(v)??0)+1);const bins=[...counts].sort((a,b)=>a[0]-b[0]),d=canvas(dist,t("distribution"),"distribution"),dmax=Math.max(1,...bins.map(b=>b[1])),bw=(d.width-50)/Math.max(1,bins.length);
  d.ctx.fillStyle=d.fg;d.ctx.fillText(config.widgets.distribution.yLabel||t("count"),1,13);bins.forEach(([v,n],i)=>{const xx=34+i*bw,hh=(d.height-65)*n/dmax;d.ctx.fillStyle=config.widgets.distribution.color;if(config.widgets.distribution.type==="dot"){d.ctx.beginPath();d.ctx.arc(xx+bw/2,d.height-42-hh,4,0,Math.PI*2);d.ctx.fill()}else d.ctx.fillRect(xx,d.height-42-hh,Math.max(2,bw-4),hh);d.ctx.fillStyle=d.fg;d.ctx.fillText(String(v),xx,d.height-24)});
  d.ctx.fillText(config.widgets.distribution.xLabel||m.unit,34,d.height-4);
  dist.append(el("small",t("known")+" "+m.total.known+" · "+t("unknown")+" "+m.total.unknown+" · "+t("provisionalCount")+": "+m.total.provisional));
  if(view==="analytics"){
    const sourcePanel=panel("sourceQuality",t("sourceQuality")),tw=el("div",undefined,"table-wrap"),st=el("table"),sh=el("thead"),sr=el("tr");
    for(const name of ["channel","unit","count","known","unknown","mean","provisionalCount"])sr.append(el("th",t(name)));sh.append(sr);st.append(sh);
    const sb=el("tbody");
    for(const channel of ["POLL","GUARD","SESS-COUNT","SESS-FLEX"]){
      const item=buildReport(data,{...f,channel},view),r=el("tr");
      for(const v of [channel,item.unit,fmt(item.rows),fmt(item.total.known),fmt(item.total.unknown),fmt(item.total.mean),fmt(item.total.provisional)])r.append(el("td",v));
      sb.append(r);
    }st.append(sb);tw.append(st);sourcePanel.append(tw);
  }
  const detail=panel("table",t("table")),wrap=el("div",undefined,"table-wrap"),tt=el("table"),header=el("tr");for(const label of ["group","count","known","unknown","provisionalCount","mean","peak"])header.append(el("th",t(label)));const hd=el("thead");hd.append(header);tt.append(hd);const bd=el("tbody");
  for(const g of m.groups){const row=el("tr"),td=el("td"),button=el("button",g.name);button.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});td.append(button);row.append(td);for(const v of [g.count,g.known,g.unknown,g.provisional,g.mean,g.peak])row.append(el("td",fmt(v)));bd.append(row)}tt.append(bd);wrap.append(tt);detail.append(wrap);

}
