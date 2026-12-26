// Render reports with local DOM/Canvas only; no external libraries.
import {buildReport,zoomRange,brushedRange,reportTrendSeries,reportMeasure,sampleQuantiles,reportPresentation} from "./report-model.mjs";
import {defaultReportPage,validateReportPage,moveReportWidget,dropReportWidget,reportTypes,trendMetrics,resizeReportWidget,moveVisibleReportWidget,toggleReportWidgetWidth} from "./report-settings.mjs";
const dict={
ru:{provisionalCount:"Предварительные наблюдения",observations:"Наблюдения",known:"Известные",products:"Программы",users:"Пользователи",computers:"Компьютеры",mean:"Среднее известных",peak:"Пик наблюдения",trend:"Динамика среднего",ranking:"Рейтинг по среднему",heat:"Тепловая карта активности",quality:"Полнота данных",distribution:"Распределение значений",sourceQuality:"Состояние источников — раздельно",channel:"Канал",unit:"Единица",table:"Детализация по группам",group:"Группа",count:"Наблюдения",missing:"Нет данных",prelim:"Известные, предварительные",closed:"Известные, закрытые",unknown:"Неизвестные",zoom:"Колесо — масштаб; протяните мышью — выделить период",reset:"Сброс масштаба",in:"Приблизить",out:"Отдалить",sample:"Один 5-минутный снимок в день на выбранную область; значения не являются дневными суммами, длительностью работы или ёмкостью лицензий.",top:"Первые 12 групп по среднему",value:"Значение",date:"Дата UTC",empty:"Нет наблюдений",click:"Нажмите на группу или ячейку для фильтрации"},
en:{provisionalCount:"Provisional observations",observations:"Observations",known:"Known",products:"Software",users:"Users",computers:"Computers",mean:"Mean of known",peak:"Peak observation",trend:"Mean trend",ranking:"Ranking by mean",heat:"Activity heatmap",quality:"Data completeness",distribution:"Value distribution",sourceQuality:"Source status — separately",channel:"Channel",unit:"Unit",table:"Grouped details",group:"Group",count:"Observations",missing:"No data",prelim:"Known, provisional",closed:"Known, closed",unknown:"Unknown",zoom:"Wheel to zoom; drag to select a period",reset:"Reset zoom",in:"Zoom in",out:"Zoom out",sample:"One five-minute snapshot per day per selected scope; not daily totals, runtime or license capacity.",top:"Top 12 groups by mean",value:"Value",date:"UTC date",empty:"No observations",click:"Click a group or cell to filter"}
};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const fmt=n=>n===null||n===undefined?"—":Number(n.toFixed(2)).toLocaleString();
let key="",range=null;
const openSettings=new Set(),layoutEditing=new Set();
export function resetReportZoom(){key="";range=null}
export function reportConfigPanel(view,lang,pageConfig,onConfig,session=null,expanded=false){
  const config=validateReportPage(pageConfig,view);
  const words=lang==="en"?{layout:"Report layout and widgets",show:"Show",wide:"Full width",type:"Type",color:"Color",font:"Font, px",height:"Height, px",x:"X caption",y:"Y caption",note:"Comment",up:"Move up",down:"Move down",reset:"Reset page layout",line:"Line","multi-line":"Multi-series lines",area:"Area",column:"Columns",bar:"Bars",dot:"Dots",donut:"Donut",pie:"Pie",heatmap:"Heatmap",table:"Table"}:{layout:"Настройки отчёта и виджетов",show:"Показывать",wide:"На всю ширину",type:"Вид",color:"Цвет",font:"Шрифт, px",height:"Высота, px",x:"Подпись X",y:"Подпись Y",note:"Комментарий",up:"Выше",down:"Ниже",reset:"Сброс настроек страницы",line:"Линия","multi-line":"Несколько рядов",area:"Область",column:"Столбцы",bar:"Полосы",dot:"Точки",donut:"Кольцо",pie:"Круг",heatmap:"Тепловая карта",table:"Таблица"};
  const labels=id=>words[id]??id;
  const en=lang==="en",measureLabels=en?{"mean":"Mean of known samples","known-share":"Known / received, %","positive-share":"Positive / known, %"}:{"mean":"Среднее известных","known-share":"Известные / полученные, %","positive-share":"Положительные / известные, %"};
  const t=k=>dict[lang]?.[k]??dict.ru[k]??k;
    const details=el("details",undefined,"report-config");details.open=expanded||openSettings.has(view);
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
      if(id==="trend"){const l=el("label",en?"Measure":"Показатель"),select=el("select",undefined,"report-measure");for(const metric of trendMetrics){const o=el("option",measureLabels[metric]);o.value=metric;select.append(o)}select.value=w.metric;select.onchange=()=>patch("metric",select.value);l.append(select);card.append(l)}
      if(["trend","distribution"].includes(id)){input("xLabel","x","text");input("yLabel","y","text")}
      input("annotation","note","text");
      const actions=el("div",undefined,"report-toolbar");for(const [offset,caption] of [[-1,"up"],[1,"down"]]){const b=el("button",labels(caption));b.disabled=config.order.indexOf(id)+offset<0||config.order.indexOf(id)+offset>=config.order.length;b.onclick=()=>update(moveReportWidget(config,view,id,offset));actions.append(b)}
      card.append(actions);cards.append(card);
    }
    details.append(cards);return details;
}
export function renderReport(container,data,filters,view,lang,onFilter,settings,pageConfig=defaultReportPage(view),onConfig=null,session=null){
  const config=validateReportPage(pageConfig,view);
  const words=lang==="en"?{layout:"Report layout and widgets",show:"Show",wide:"Full width",type:"Type",color:"Color",font:"Font, px",height:"Height, px",x:"X caption",y:"Y caption",note:"Comment",up:"Move up",down:"Move down",reset:"Reset page layout",line:"Line","multi-line":"Multi-series lines",area:"Area",column:"Columns",bar:"Bars",dot:"Dots",donut:"Donut",pie:"Pie",heatmap:"Heatmap",table:"Table"}:{layout:"Настройки отчёта и виджетов",show:"Показывать",wide:"На всю ширину",type:"Вид",color:"Цвет",font:"Шрифт, px",height:"Высота, px",x:"Подпись X",y:"Подпись Y",note:"Комментарий",up:"Выше",down:"Ниже",reset:"Сброс настроек страницы",line:"Линия","multi-line":"Несколько рядов",area:"Область",column:"Столбцы",bar:"Полосы",dot:"Точки",donut:"Кольцо",pie:"Круг",heatmap:"Тепловая карта",table:"Таблица"};
  const labels=id=>words[id]??id;
  const en=lang==="en",measureLabels=en?{"mean":"Mean of known samples","known-share":"Known / received, %","positive-share":"Positive / known, %"}:{"mean":"Среднее известных","known-share":"Известные / полученные, %","positive-share":"Положительные / известные, %"};
  const measure=point=>reportMeasure(point,config.widgets.trend.metric);
  const trendUnit=config.widgets.trend.metric==="mean"?null:"%";
  const t=k=>dict[lang]?.[k]??dict.ru[k]??k,base=buildReport(data,filters,view),k=JSON.stringify(filters);
  if(key!==k||!range){key=k;range=[0,base.days.length-1]}
  const f={...filters,from:base.days[range[0]],to:base.days[range[1]]},m=range[0]===0&&range[1]===base.days.length-1?base:buildReport(data,f,view);
  const redraw=next=>{range=next;renderReport(container,data,filters,view,lang,onFilter,settings,config,onConfig,session)};
  container.replaceChildren();
  const kpis=el("div",undefined,"report-kpis");
  const content=reportPresentation(m,lang);
  for(const [label,v] of content.kpis){
    const a=el("article",undefined,"panel report-kpi");a.append(el("span",label),el("strong",fmt(v)));kpis.append(a);
  }
  container.append(kpis,el("p",content.description,"report-purpose"),el("p",t("sample")+" · "+m.unit,"report-note"));
  if(onConfig){
    const bar=el("div",undefined,"report-toolbar"),toggle=el("button",layoutEditing.has(view)?(en?"Finish layout editing":"Завершить настройку расположения"):(en?"Edit layout on dashboard":"Настроить расположение на дашборде"),"report-layout-toggle");
    toggle.setAttribute("aria-pressed",String(layoutEditing.has(view)));
    toggle.onclick=()=>{if(layoutEditing.has(view))layoutEditing.delete(view);else layoutEditing.add(view);redraw(range)};bar.append(toggle);container.append(bar);
  }

  if(session&&session.draft){const banner=el("p",lang==="en"?"Report profile preview — changes are not saved":"Предпросмотр профиля отчётов — изменения не сохранены","report-draft");banner.setAttribute("role","status");container.append(banner);
    const actions=el("div",undefined,"report-toolbar");const save=el("button",en?"Save report draft":"Сохранить черновик отчётов"),discard=el("button",en?"Discard report preview":"Отменить предпросмотр отчётов");
    save.onclick=session.publish;discard.onclick=session.discard;actions.append(save,discard);container.append(actions)}
  if(onConfig)container.append(reportConfigPanel(view,lang,config,onConfig,session));
  const grid=el("div",undefined,"report-grid");container.append(grid);
  const panels=new Map(),resizeControls=new Map();let dashboardDrag=null;
  for(const id of config.order){
    const w=config.widgets[id],p=el("article",undefined,"panel report-panel report-"+id+(w.wide?" report-wide":""));
    p.setAttribute("data-widget",id);
    if(config.widgets[id].visible)grid.append(p);
    panels.set(id,p);
  }
  function panel(id,title){
    const w=config.widgets[id],p=panels.get(id);
    p.style.fontSize=w.fontSize+"px";p.style.setProperty?.("--widget-font",w.fontSize+"px");p.style.setProperty?.("--widget-height",w.height+"px");
    p.append(el("h2",title));
    if(onConfig&&layoutEditing.has(view)&&w.visible){
      const tools=el("div",undefined,"report-toolbar report-layout-tools");
      const drag=el("button","↕","report-direct-drag");drag.draggable=true;drag.setAttribute("aria-label",en?"Drag "+title:"Переместить "+title);
      drag.addEventListener("dragstart",e=>{dashboardDrag=id;e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move"});
      drag.addEventListener("dragend",()=>{dashboardDrag=null});
      p.addEventListener("dragover",e=>{if(dashboardDrag)e.preventDefault()});
      p.addEventListener("drop",e=>{if(!dashboardDrag)return;e.preventDefault();const from=dashboardDrag;dashboardDrag=null;onConfig(dropReportWidget(config,view,from,id))});
      tools.append(drag);
      const visible=config.order.filter(x=>config.widgets[x].visible),i=visible.indexOf(id);
      for(const [step,name] of [[-1,en?"Up":"Выше"],[1,en?"Down":"Ниже"]]){
        const b=el("button",name);b.disabled=i+step<0||i+step>=visible.length;b.onclick=()=>onConfig(moveVisibleReportWidget(config,view,id,step));tools.append(b)
      }
      const wide=el("button",w.wide?(en?"Half width":"Половина ширины"):(en?"Full width":"На всю ширину"));wide.onclick=()=>onConfig(toggleReportWidgetWidth(config,view,id));tools.append(wide);
      const resize=el("div",undefined,"report-resize-control"),handle=el("button","↕ "+w.height+" px","report-resize-handle");
      handle.setAttribute("aria-label",(en?"Resize height, drag or use arrow keys: ":"Высота, перетащите или используйте стрелки: ")+w.height+" px");
      let gesture=null;
      const cancel=()=>{if(gesture){if(gesture.target)gesture.target.style[gesture.prop]=gesture.original;gesture=null}handle.textContent="↕ "+w.height+" px";p.style.outline=""};
      handle.addEventListener("pointerdown",e=>{if(gesture||e.button!==0||!Number.isFinite(e.clientY))return;e.preventDefault();const target=p.querySelector?.(".report-canvas, .rank-list, .heat-scroll, .table-wrap"),prop=target?.tagName==="CANVAS"?"height":"maxHeight";
        gesture={id:e.pointerId,y:e.clientY,target,prop,original:target?.style[prop]??""};handle.setPointerCapture(e.pointerId);p.style.outline="1px dashed var(--accent)"});
      handle.addEventListener("pointermove",e=>{if(!gesture||gesture.id!==e.pointerId)return;const next=resizeReportWidget(config,view,id,e.clientY-gesture.y);handle.textContent="↕ "+next.widgets[id].height+" px";if(gesture.target)gesture.target.style[gesture.prop]=next.widgets[id].height+"px"});
      handle.addEventListener("pointerup",e=>{if(!gesture||gesture.id!==e.pointerId)return;const delta=e.clientY-gesture.y;cancel();const next=resizeReportWidget(config,view,id,delta);if(next.widgets[id].height!==w.height)onConfig(next)});
      handle.addEventListener("pointercancel",e=>{if(gesture&&gesture.id===e.pointerId)cancel()});handle.addEventListener("lostpointercapture",e=>{if(gesture&&gesture.id===e.pointerId)cancel()});
      handle.addEventListener("keydown",e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();onConfig(resizeReportWidget(config,view,id,e.key==="ArrowUp"?-20:20))}});
      resize.append(handle);p.append(tools);resizeControls.set(id,resize)
    }
    if(w.annotation)p.append(el("p",w.annotation,"report-note"));return p
  }
  function canvas(p,name,id){
    const {height,fontSize,color}=config.widgets[id];
    const c=el("canvas",undefined,"report-canvas");c.style.height=height+"px";c.setAttribute("role","img");c.setAttribute("aria-label",name);p.append(c);
    const width=Math.max(240,Math.floor(c.clientWidth)),dpr=window.devicePixelRatio||1;c.width=width*dpr;c.height=height*dpr;
    const ctx=c.getContext("2d");ctx.scale(dpr,dpr);
    const css=getComputedStyle(document.documentElement);ctx.font=fontSize+"px system-ui";return {c,ctx,width,height,fg:css.getPropertyValue("--muted").trim(),line:css.getPropertyValue("--line").trim(),accent:color};
  }
  const trend=panel("trend",measureLabels[config.widgets.trend.metric]+" · "+(trendUnit??m.unit)),toolbar=el("div",undefined,"report-toolbar"),rangeText=el("span",f.from+" — "+f.to,"report-range");
  toolbar.append(rangeText);
  for(const [label,action] of [["in",()=>redraw(zoomRange(base.days.length,range,.5,1))],["out",()=>redraw(zoomRange(base.days.length,range,.5,-1))],["reset",()=>redraw([0,base.days.length-1])]]){const b=el("button",t(label));b.onclick=action;toolbar.append(b)}
  trend.append(toolbar);const a=canvas(trend,t("trend"),"trend"),{c,ctx,width:w,height:h,fg,line,accent}=a;
  const trendStyle=config.widgets.trend,multiple=trendStyle.type==="multi-line",series=multiple?reportTrendSeries(base,range):[];
  const colors=[accent,"#e6a04c","#8b83e4","#58a778"];
  const left=48,right=w-15,top=22,bottom=h-45,plotW=right-left,plotH=bottom-top,peak=trendUnit?100:Math.max(1,...(multiple?series.flatMap(s=>s.points):m.trend).map(x=>measure(x)??0)),x=i=>left+plotW*(m.trend.length===1?.5:i/(m.trend.length-1)),y=v=>bottom-plotH*v/peak;
  ctx.fillStyle=fg;ctx.strokeStyle=line;for(let i=0;i<=4;i++){let yy=bottom-plotH*i/4;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(fmt(peak*i/4),2,yy+4)}
  ctx.strokeStyle=accent;ctx.lineWidth=2;
  if(multiple){
    for(const [j,s] of series.entries()){
      ctx.strokeStyle=colors[j];ctx.fillStyle=colors[j];let started=false;ctx.beginPath();
      s.points.forEach((d,i)=>{if(measure(d)===null){started=false;return}if(started)ctx.lineTo(x(i),y(measure(d)));else ctx.moveTo(x(i),y(measure(d)));started=true});ctx.stroke();
      s.points.forEach((d,i)=>{if(measure(d)!==null){ctx.beginPath();ctx.arc(x(i),y(measure(d)),d.provisional?4:2.5,0,Math.PI*2);if(d.provisional)ctx.stroke();else ctx.fill()}});
    }
  }else if(trendStyle.type==="column"){
    const bw=Math.min(32,plotW/Math.max(1,m.trend.length)*.65);
    m.trend.forEach((d,i)=>{if(measure(d)!==null){ctx.fillStyle=d.provisional?"#eab35b":accent;const xx=Math.max(left,Math.min(right-bw,x(i)-bw/2));ctx.fillRect(xx,y(measure(d)),bw,Math.max(1,bottom-y(measure(d))))}});
  }else{
    let segment=[];
    const flush=()=>{if(!segment.length)return;ctx.beginPath();segment.forEach(([xx,yy],i)=>i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy));ctx.stroke();
      if(trendStyle.type==="area"){ctx.lineTo(segment.at(-1)[0],bottom);ctx.lineTo(segment[0][0],bottom);ctx.closePath();ctx.fillStyle=accent+"44";ctx.fill()}segment=[]};
    m.trend.forEach((d,i)=>{if(measure(d)===null)flush();else segment.push([x(i),y(measure(d))])});flush()
  }
  ctx.fillStyle=fg;ctx.fillText(trendStyle.yLabel||(trendUnit??m.unit),left,12);ctx.fillText(trendStyle.xLabel||t("date"),left,h-4);
  m.trend.forEach((d,i)=>{if(measure(d)!==null&&!multiple&&trendStyle.type!=="column"){ctx.beginPath();ctx.arc(x(i),y(measure(d)),2.6,0,Math.PI*2);ctx.fillStyle=d.provisional?"#eab35b":accent;ctx.fill()}if(i%Math.max(1,Math.ceil(m.trend.length/7))===0||i===m.trend.length-1){ctx.fillStyle=fg;ctx.fillText(d.date.slice(5),Math.min(right-28,x(i)-12),bottom+16)}});
  const selection=el("div",undefined,"report-brush");selection.hidden=true;const holder=el("div",undefined,"report-plot");c.replaceWith(holder);holder.append(c,selection);
  let drag=null;const fraction=e=>Math.max(0,Math.min(1,(e.clientX-c.getBoundingClientRect().left-left)/plotW));
  c.tabIndex=0;c.style.touchAction="none";
  c.addEventListener("wheel",e=>{e.preventDefault();if(e.deltaY!==0)redraw(zoomRange(base.days.length,range,fraction(e),e.deltaY<0?1:-1))},{passive:false});
  c.addEventListener("pointerdown",e=>{if(e.button!==0)return;drag={fraction:fraction(e),x:e.clientX};selection.hidden=false;selection.style.left=(left+plotW*drag.fraction)+"px";selection.style.width="0px";c.setPointerCapture(e.pointerId)});
  c.addEventListener("pointerup",e=>{if(!drag)return;const start=drag;drag=null;selection.hidden=true;if(Math.abs(e.clientX-start.x)>6)redraw(brushedRange(range,start.fraction,fraction(e)))});
  c.addEventListener("pointercancel",()=>{drag=null;selection.hidden=true});
  c.addEventListener("pointermove",e=>{if(drag){const a=drag.fraction,b=fraction(e);selection.style.left=(left+plotW*Math.min(a,b))+"px";selection.style.width=(plotW*Math.abs(a-b))+"px"}const d=m.trend[Math.round(fraction(e)*(m.trend.length-1))];c.title=multiple?d.date+" · "+series.map(s=>{const p=s.points[Math.round(fraction(e)*(m.trend.length-1))];return s.name+": "+fmt(measure(p))+" ("+p.known+"/"+p.count+")"+(p.provisional?" ◇":"")}).join(" · "):d.date+": "+fmt(measure(d))+" · "+t("known")+" "+d.known+"/"+d.count});
  c.addEventListener("keydown",e=>{if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();redraw(zoomRange(base.days.length,range,.5,e.key==="-"?-1:1))}else if(e.key==="Escape")redraw([0,base.days.length-1])});
  trend.append(el("small",t("zoom")));
  if(trendUnit)trend.append(el("small",en?"Percent of received rows or known samples, not time utilization or coverage of absent observations.":"Процент полученных строк или известных снимков; не доля времени работы и не охват отсутствующих наблюдений."));
  const filterKey={product_id:"product",user_id:"user",device_id:"device"}[m.dimension];
  if(multiple){
    const legend=el("div",undefined,"report-toolbar");series.forEach((s,i)=>{
      const b=el("button",s.name,"report-series");b.style.borderColor=colors[i];b.setAttribute("aria-label",s.name+" · "+t("click"));b.onclick=()=>onFilter({[filterKey]:s.name,from:f.from,to:f.to});legend.append(b)
    });trend.append(legend,el("small",lang==="en"?"Top 4 groups by mean in the original filtered range, chosen measure, no summed sources; open marker = provisional.":"4 группы с наибольшим средним в исходном фильтре; выбранный показатель, без суммирования источников; полый маркер — предварительность."));
  }
  const rank=panel("ranking",content.ranking+" · "+m.unit),rankList=el("div",undefined,"rank-list"),max=Math.max(1,...m.groups.map(g=>g.mean??0));
  for(const g of m.groups.slice(0,10)){
    const b=el("button",undefined,"rank-row");b.append(el("span",g.name,"rank-label"));const track=el("span",undefined,"rank-track"),bar=el("span",undefined,"rank-bar");bar.style.width=((g.mean??0)/max*100)+"%";bar.style.background=config.widgets.ranking.color;if(config.widgets.ranking.type==="dot"){bar.classList.add("rank-dot");bar.style.left="calc("+((g.mean??0)/max*100)+"% + "+(4-8*(g.mean??0)/max)+"px)";bar.style.width="8px"}if(g.mean!==null)track.append(bar);b.append(track,el("strong",fmt(g.mean)));b.title=g.name+" · "+t("provisionalCount")+": "+g.provisional;b.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});rankList.append(b);
  }
  if(!m.groups.length)rankList.append(el("p",t("empty")));rank.append(rankList,el("small",t("click")+" · "+t("provisionalCount")+": "+m.total.provisional));
  const heat=panel("heat",content.heat),scroll=el("div",undefined,"heat-scroll"),table=el("table",undefined,"report-matrix"),thead=el("thead"),hr=el("tr");hr.append(el("th",content.group));
  for(const d of m.days){const th=el("th",d.slice(5));th.title=d;hr.append(th)}thead.append(hr);table.append(thead);
  const body=el("tbody"),heatMax=Math.max(1,...m.matrix.flatMap(g=>g.cells.map(c=>c.mean??0)));
  for(const g of m.matrix){const r=el("tr"),th=el("th",g.name);r.append(th);g.cells.forEach((v,i)=>{const td=el("td"),b=el("button",v.mean===null?"·":fmt(v.mean),"heat-cell");if(v.mean!==null){b.style.backgroundColor=config.widgets.heat.color+Math.round(45+210*v.mean/heatMax).toString(16).padStart(2,"0");if(v.mean/heatMax>.6)b.style.color="#10252d"}else b.classList.add("heat-missing");if(v.provisional)b.classList.add("heat-preliminary");
    b.title=g.name+" · "+m.days[i]+" · "+fmt(v.mean)+" · "+t("known")+" "+v.known+"/"+v.count+(v.provisional?" · "+t("provisionalCount")+": "+v.provisional:"");b.setAttribute("aria-label",b.title);b.disabled=!v.count;b.onclick=()=>onFilter({[filterKey]:g.name,from:m.days[i],to:m.days[i]});td.append(b);r.append(td)});body.append(r)}
  table.append(body);scroll.append(table);heat.append(scroll,el("small",t("top")+" · "+t("click")+" · "+t("missing")+": ·"+" · "+t("provisionalCount")+": ◇"));
  if(m.crossMatrix){
    const cross=m.crossMatrix,crossKey={product_id:"product",user_id:"user"}[cross.dimension];
    const caption=el("h3",view==="programs"?(en?"Software × users":"ПО × пользователи"):view==="users"?(en?"Users × software":"Пользователи × ПО"):(en?"Computers × software":"Компьютеры × ПО"));
    const cs=el("div",undefined,"heat-scroll"),ct=el("table",undefined,"report-matrix cross-matrix"),ch=el("thead"),cr=el("tr");cr.append(el("th",content.group));for(const name of cross.columns)cr.append(el("th",name));ch.append(cr);ct.append(ch);
    const cb=el("tbody"),scale=Math.max(1,...cross.rows.flatMap(r=>r.cells.map(c=>c.positive)));
    for(const row of cross.rows){const tr=el("tr");tr.append(el("th",row.name));row.cells.forEach((cell,i)=>{
      const td=el("td"),b=el("button",cell.known?fmt(cell.positive):"·","cross-cell heat-cell");
      if(cell.known){b.style.backgroundColor=config.widgets.heat.color+Math.round(45+210*cell.positive/scale).toString(16).padStart(2,"0");if(cell.positive/scale>.6)b.style.color="#10252d"}else b.classList.add("heat-missing");
      if(cell.provisional)b.classList.add("heat-preliminary");
      b.title=row.name+" · "+cross.columns[i]+" · "+(en?"Positive / known: ":"Положительные / известные: ")+cell.positive+"/"+cell.known;b.setAttribute("aria-label",b.title);b.disabled=!cell.count;
      b.onclick=()=>onFilter({[filterKey]:row.name,[crossKey]:cross.columns[i],from:f.from,to:f.to});td.append(b);tr.append(td)
    });cb.append(tr)}ct.append(cb);cs.append(ct);heat.append(caption,cs,el("small",en?"Top 12 groups and 12 related identities; cell = number of positive known snapshots, not hours. Click to filter both dimensions.":"До 12 групп и 12 связанных объектов; ячейка = число положительных известных снимков, не часы. Клик фильтрует оба измерения."));
  }
  const quality=panel("quality",t("quality")),q=canvas(quality,t("quality"),"quality"),parts=[[m.quality.knownClosed,"#38b9ba",t("closed")],[m.quality.knownPrelim,"#eab35b",t("prelim")],[m.quality.unknown,"#657487",t("unknown")]];
  let start=-Math.PI/2;const radius=Math.min(q.width/3,q.height/2-10,74),cx=q.width/2,cy=q.height/2;
  for(const [v,color] of parts){const end=start+2*Math.PI*v/Math.max(1,m.rows);q.ctx.beginPath();q.ctx.arc(cx,cy,radius,start,end);if(config.widgets.quality.type==="donut")q.ctx.arc(cx,cy,radius*.64,end,start,true);else q.ctx.lineTo(cx,cy);q.ctx.closePath();q.ctx.fillStyle=color;q.ctx.fill();start=end}
  q.ctx.fillStyle=q.fg;q.ctx.textAlign="center";q.ctx.font="bold 18px system-ui";if(config.widgets.quality.type==="donut")q.ctx.fillText(fmt(m.rows),cx,cy+5);q.ctx.textAlign="start";
  for(const [v,color,label] of parts){const legend=el("div",undefined,"quality-legend"),swatch=el("span",undefined,"quality-dot");swatch.style.background=color;legend.append(swatch,el("span",label),el("strong",fmt(v)));quality.append(legend)}
  const dist=panel("distribution",t("distribution")+" · "+m.unit),counts=new Map();for(const v of m.values)counts.set(v,(counts.get(v)??0)+1);const bins=[...counts].sort((a,b)=>a[0]-b[0]),d=canvas(dist,t("distribution"),"distribution"),dmax=Math.max(1,...bins.map(b=>b[1])),bw=(d.width-50)/Math.max(1,bins.length);
  d.ctx.fillStyle=d.fg;d.ctx.fillText(config.widgets.distribution.yLabel||t("count"),1,13);bins.forEach(([v,n],i)=>{const xx=34+i*bw,hh=(d.height-65)*n/dmax;d.ctx.fillStyle=config.widgets.distribution.color;if(config.widgets.distribution.type==="dot"){d.ctx.beginPath();d.ctx.arc(xx+bw/2,d.height-42-hh,4,0,Math.PI*2);d.ctx.fill()}else d.ctx.fillRect(xx,d.height-42-hh,Math.max(2,bw-4),hh);d.ctx.fillStyle=d.fg;d.ctx.fillText(String(v),xx,d.height-24)});
  d.ctx.fillText(config.widgets.distribution.xLabel||m.unit,34,d.height-4);
  const quantiles=sampleQuantiles(m.values);dist.append(el("small","P50: "+fmt(quantiles.p50)+" · P95: "+fmt(quantiles.p95)+" "+m.unit+" · "+(en?"nearest rank, known samples":"ближайший ранг, известные снимки")));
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
  const detail=panel("table",content.table),wrap=el("div",undefined,"table-wrap"),tt=el("table"),header=el("tr");for(const label of [content.group,...content.columns.map(c=>c[0]),...["count","known","unknown","provisionalCount","mean","peak"].map(t)])header.append(el("th",label));const hd=el("thead");hd.append(header);tt.append(hd);const bd=el("tbody");
  for(const g of m.groups){const row=el("tr"),td=el("td"),button=el("button",g.name);button.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});td.append(button);row.append(td);for(const v of [...content.columns.map(c=>c[1](g)),g.count,g.known,g.unknown,g.provisional,g.mean,g.peak])row.append(el("td",fmt(v)));bd.append(row)}tt.append(bd);wrap.append(tt);detail.append(wrap);
  for(const [id,control] of resizeControls)panels.get(id).append(control);
}
