// Render reports with local DOM/Canvas only; no external libraries.
import {buildReport,zoomRange,brushedRange} from "./report-model.mjs";
const dict={
ru:{observations:"Наблюдения",known:"Известные",products:"Программы",users:"Пользователи",computers:"Компьютеры",mean:"Среднее известных",peak:"Пик наблюдения",trend:"Динамика среднего",ranking:"Рейтинг по среднему",heat:"Тепловая карта активности",quality:"Полнота данных",distribution:"Распределение значений",sourceQuality:"Состояние источников — раздельно",channel:"Канал",unit:"Единица",table:"Детализация по группам",group:"Группа",count:"Наблюдения",missing:"Нет данных",prelim:"Известные, предварительные",closed:"Известные, закрытые",unknown:"Неизвестные",zoom:"Колесо — масштаб; протяните мышью — выделить период",reset:"Сброс масштаба",in:"Приблизить",out:"Отдалить",sample:"Один 5-минутный снимок в день на выбранную область; значения не являются дневными суммами, длительностью работы или ёмкостью лицензий.",top:"Первые 12 групп по среднему",value:"Значение",date:"Дата UTC",empty:"Нет наблюдений",click:"Нажмите на группу или ячейку для фильтрации"},
en:{observations:"Observations",known:"Known",products:"Software",users:"Users",computers:"Computers",mean:"Mean of known",peak:"Peak observation",trend:"Mean trend",ranking:"Ranking by mean",heat:"Activity heatmap",quality:"Data completeness",distribution:"Value distribution",sourceQuality:"Source status — separately",channel:"Channel",unit:"Unit",table:"Grouped details",group:"Group",count:"Observations",missing:"No data",prelim:"Known, provisional",closed:"Known, closed",unknown:"Unknown",zoom:"Wheel to zoom; drag to select a period",reset:"Reset zoom",in:"Zoom in",out:"Zoom out",sample:"One five-minute snapshot per day per selected scope; not daily totals, runtime or license capacity.",top:"Top 12 groups by mean",value:"Value",date:"UTC date",empty:"No observations",click:"Click a group or cell to filter"}
};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const fmt=n=>n===null||n===undefined?"—":Number(n.toFixed(2)).toLocaleString();
let key="",range=null;
export function resetReportZoom(){key="";range=null}
export function renderReport(container,data,filters,view,lang,onFilter,settings){
  const t=k=>dict[lang]?.[k]??dict.ru[k]??k,base=buildReport(data,filters,view),k=JSON.stringify(filters);
  if(key!==k||!range){key=k;range=[0,base.days.length-1]}
  const f={...filters,from:base.days[range[0]],to:base.days[range[1]]},m=range[0]===0&&range[1]===base.days.length-1?base:buildReport(data,f,view);
  const redraw=next=>{range=next;renderReport(container,data,filters,view,lang,onFilter,settings)};
  container.replaceChildren();
  const kpis=el("div",undefined,"report-kpis");
  for(const [k,v] of [["observations",m.rows],["products",m.unique.products],["users",m.unique.users],["computers",m.unique.computers],["mean",m.total.mean],["peak",m.total.peak]]){
    const a=el("article",undefined,"panel report-kpi");a.append(el("span",t(k)),el("strong",fmt(v)));kpis.append(a);
  }
  container.append(kpis,el("p",t("sample")+" · "+m.unit,"report-note"));
  const grid=el("div",undefined,"report-grid");container.append(grid);
  function panel(title,cls=""){const p=el("article",undefined,"panel report-panel "+cls);p.append(el("h2",title));grid.append(p);return p}
  function canvas(p,name,height=220){
    const c=el("canvas",undefined,"report-canvas");c.style.height=height+"px";c.setAttribute("role","img");c.setAttribute("aria-label",name);p.append(c);
    const width=Math.max(240,Math.floor(c.clientWidth)),dpr=window.devicePixelRatio||1;c.width=width*dpr;c.height=height*dpr;
    const ctx=c.getContext("2d");ctx.scale(dpr,dpr);
    const css=getComputedStyle(document.documentElement);ctx.font="12px system-ui";return {c,ctx,width,height,fg:css.getPropertyValue("--muted").trim(),line:css.getPropertyValue("--line").trim(),accent:settings.color};
  }
  const trend=panel(t("trend")+" · "+m.unit,"report-trend"),toolbar=el("div",undefined,"report-toolbar"),rangeText=el("span",f.from+" — "+f.to,"report-range");
  toolbar.append(rangeText);
  for(const [label,action] of [["in",()=>redraw(zoomRange(base.days.length,range,.5,1))],["out",()=>redraw(zoomRange(base.days.length,range,.5,-1))],["reset",()=>redraw([0,base.days.length-1])]]){const b=el("button",t(label));b.onclick=action;toolbar.append(b)}
  trend.append(toolbar);const a=canvas(trend,t("trend"),Math.min(300,settings.chartHeight)),{c,ctx,width:w,height:h,fg,line,accent}=a;
  const left=48,right=w-15,top=12,bottom=h-32,plotW=right-left,plotH=bottom-top,peak=Math.max(1,...m.trend.map(x=>x.mean??0)),x=i=>left+plotW*(m.trend.length===1?.5:i/(m.trend.length-1)),y=v=>bottom-plotH*v/peak;
  ctx.fillStyle=fg;ctx.strokeStyle=line;for(let i=0;i<=4;i++){let yy=bottom-plotH*i/4;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(fmt(peak*i/4),2,yy+4)}
  ctx.strokeStyle=accent;ctx.lineWidth=2;let started=false;ctx.beginPath();
  m.trend.forEach((d,i)=>{if(d.mean===null){started=false;return}if(started)ctx.lineTo(x(i),y(d.mean));else ctx.moveTo(x(i),y(d.mean));started=true});ctx.stroke();
  m.trend.forEach((d,i)=>{if(d.mean!==null){ctx.beginPath();ctx.arc(x(i),y(d.mean),2.6,0,Math.PI*2);ctx.fillStyle=d.provisional?"#eab35b":accent;ctx.fill()}if(i%Math.max(1,Math.ceil(m.trend.length/7))===0||i===m.trend.length-1){ctx.fillStyle=fg;ctx.fillText(d.date.slice(5),Math.min(right-28,x(i)-12),bottom+16)}});
  const selection=el("div",undefined,"report-brush");selection.hidden=true;const holder=el("div",undefined,"report-plot");c.replaceWith(holder);holder.append(c,selection);
  let drag=null;const fraction=e=>Math.max(0,Math.min(1,(e.clientX-c.getBoundingClientRect().left-left)/plotW));
  c.tabIndex=0;c.style.touchAction="none";
  c.addEventListener("wheel",e=>{e.preventDefault();if(e.deltaY!==0)redraw(zoomRange(base.days.length,range,fraction(e),e.deltaY<0?1:-1))},{passive:false});
  c.addEventListener("pointerdown",e=>{if(e.button!==0)return;drag={fraction:fraction(e),x:e.clientX};selection.hidden=false;selection.style.left=(left+plotW*drag.fraction)+"px";selection.style.width="0px";c.setPointerCapture(e.pointerId)});
  c.addEventListener("pointerup",e=>{if(!drag)return;const start=drag;drag=null;selection.hidden=true;if(Math.abs(e.clientX-start.x)>6)redraw(brushedRange(range,start.fraction,fraction(e)))});
  c.addEventListener("pointercancel",()=>{drag=null;selection.hidden=true});
  c.addEventListener("pointermove",e=>{if(drag){const a=drag.fraction,b=fraction(e);selection.style.left=(left+plotW*Math.min(a,b))+"px";selection.style.width=(plotW*Math.abs(a-b))+"px"}const d=m.trend[Math.round(fraction(e)*(m.trend.length-1))];c.title=d.date+": "+fmt(d.mean)+" · "+t("known")+" "+d.known+"/"+d.count});
  c.addEventListener("keydown",e=>{if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();redraw(zoomRange(base.days.length,range,.5,e.key==="-"?-1:1))}else if(e.key==="Escape")redraw([0,base.days.length-1])});
  trend.append(el("small",t("zoom")));
  const filterKey={product_id:"product",user_id:"user",device_id:"device"}[m.dimension];
  const rank=panel(t("ranking")+" · "+m.unit),max=Math.max(1,...m.groups.map(g=>g.mean??0));
  for(const g of m.groups.slice(0,10)){
    const b=el("button",undefined,"rank-row");b.append(el("span",g.name,"rank-label"));const track=el("span",undefined,"rank-track"),bar=el("span",undefined,"rank-bar");bar.style.width=((g.mean??0)/max*100)+"%";bar.style.background=settings.color;track.append(bar);b.append(track,el("strong",fmt(g.mean)));b.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});rank.append(b);
  }
  if(!m.groups.length)rank.append(el("p",t("empty")));rank.append(el("small",t("click")));
  const heat=panel(t("heat"),"report-heat"),scroll=el("div",undefined,"heat-scroll"),table=el("table",undefined,"report-matrix"),thead=el("thead"),hr=el("tr");hr.append(el("th",t("group")));
  for(const d of m.days){const th=el("th",d.slice(5));th.title=d;hr.append(th)}thead.append(hr);table.append(thead);
  const body=el("tbody"),heatMax=Math.max(1,...m.matrix.flatMap(g=>g.cells.map(c=>c.mean??0)));
  for(const g of m.matrix){const r=el("tr"),th=el("th",g.name);r.append(th);g.cells.forEach((v,i)=>{const td=el("td"),b=el("button",v.mean===null?"·":fmt(v.mean),"heat-cell");if(v.mean!==null){b.style.backgroundColor=settings.color+Math.round(45+210*v.mean/heatMax).toString(16).padStart(2,"0");if(v.mean/heatMax>.6)b.style.color="#10252d"}else b.classList.add("heat-missing");
    b.title=g.name+" · "+m.days[i]+" · "+fmt(v.mean)+" · "+t("known")+" "+v.known+"/"+v.count+(v.provisional?" · "+t("prelim"):"");b.setAttribute("aria-label",b.title);b.disabled=!v.count;b.onclick=()=>onFilter({[filterKey]:g.name,from:m.days[i],to:m.days[i]});td.append(b);r.append(td)});body.append(r)}
  table.append(body);scroll.append(table);heat.append(scroll,el("small",t("top")+" · "+t("click")+" · "+t("missing")+": ·"));
  const quality=panel(t("quality")),q=canvas(quality,t("quality"),180),parts=[[m.quality.knownClosed,"#38b9ba",t("closed")],[m.quality.knownPrelim,"#eab35b",t("prelim")],[m.quality.unknown,"#657487",t("unknown")]];
  let start=-Math.PI/2;const radius=Math.min(q.width/3,74),cx=q.width/2,cy=q.height/2;
  for(const [v,color] of parts){const end=start+2*Math.PI*v/Math.max(1,m.rows);q.ctx.beginPath();q.ctx.arc(cx,cy,radius,start,end);q.ctx.arc(cx,cy,radius*.64,end,start,true);q.ctx.closePath();q.ctx.fillStyle=color;q.ctx.fill();start=end}
  q.ctx.fillStyle=q.fg;q.ctx.textAlign="center";q.ctx.font="bold 18px system-ui";q.ctx.fillText(fmt(m.rows),cx,cy+5);q.ctx.textAlign="start";
  for(const [v,color,label] of parts){const legend=el("div",undefined,"quality-legend"),swatch=el("span",undefined,"quality-dot");swatch.style.background=color;legend.append(swatch,el("span",label),el("strong",fmt(v)));quality.append(legend)}
  const dist=panel(t("distribution")+" · "+m.unit),counts=new Map();for(const v of m.values)counts.set(v,(counts.get(v)??0)+1);const bins=[...counts].sort((a,b)=>a[0]-b[0]),d=canvas(dist,t("distribution"),205),dmax=Math.max(1,...bins.map(b=>b[1])),bw=(d.width-50)/Math.max(1,bins.length);
  d.ctx.fillStyle=d.fg;d.ctx.fillText(t("count"),1,13);bins.forEach(([v,n],i)=>{const xx=34+i*bw,hh=(d.height-45)*n/dmax;d.ctx.fillStyle=settings.color;d.ctx.fillRect(xx,d.height-27-hh,Math.max(2,bw-4),hh);d.ctx.fillStyle=d.fg;d.ctx.fillText(String(v),xx,d.height-11)});
  dist.append(el("small",t("known")+" "+m.total.known+" · "+t("unknown")+" "+m.total.unknown));
  if(view==="analytics"){
    const sourcePanel=panel(t("sourceQuality"),"report-detail"),tw=el("div",undefined,"table-wrap"),st=el("table"),sh=el("thead"),sr=el("tr");
    for(const name of ["channel","unit","count","known","unknown","mean","prelim"])sr.append(el("th",t(name)));sh.append(sr);st.append(sh);
    const sb=el("tbody");
    for(const channel of ["POLL","GUARD","SESS-COUNT","SESS-FLEX"]){
      const item=buildReport(data,{...f,channel},view),r=el("tr");
      for(const v of [channel,item.unit,fmt(item.rows),fmt(item.total.known),fmt(item.total.unknown),fmt(item.total.mean),fmt(item.total.provisional)])r.append(el("td",v));
      sb.append(r);
    }st.append(sb);tw.append(st);sourcePanel.append(tw);
  }
  const detail=panel(t("table"),"report-detail"),wrap=el("div",undefined,"table-wrap"),tt=el("table"),header=el("tr");for(const label of ["group","count","known","unknown","mean","peak"])header.append(el("th",t(label)));const hd=el("thead");hd.append(header);tt.append(hd);const bd=el("tbody");
  for(const g of m.groups){const row=el("tr"),td=el("td"),button=el("button",g.name);button.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});td.append(button);row.append(td);for(const v of [g.count,g.known,g.unknown,g.mean,g.peak])row.append(el("td",fmt(v)));bd.append(row)}tt.append(bd);wrap.append(tt);detail.append(wrap);
}
