// Fixture-only product-aligned observations. No additive assumptions or source merging.
import {assertCompatibleChartRows,channels} from "./model.mjs";
export const multiTypes=Object.freeze(["grouped-bar","product-combo","product-range","product-correlation","stacked-area","stacked-bar","stacked-percent-bar","stacked-percent-line"]);
const stackTypes=new Set(["stacked-area","stacked-bar","stacked-percent-bar","stacked-percent-line"]);
// Pairwise Pearson correlation of simultaneous known fixture measurements.
export function pairedCorrelation(a,b){
  if(a.length!==b.length)throw Error("Unaligned correlation evidence");
  let n=0,mx=0,my=0,sx=0,sy=0,c=0;
  for(let i=0;i<a.length;i++){
    const x=a[i],y=b[i];if(x===null||y===null)continue;
    if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid correlation evidence");
    n++;const dx=x-mx,dy=y-my;mx+=dx/n;my+=dy/n;sx+=dx*(x-mx);sy+=dy*(y-my);c+=dx*(y-my);
  }
  const r=n>=3&&sx>0&&sy>0?c/Math.sqrt(sx*sy):null;
  return {n,value:r===null||!Number.isFinite(r)?null:Math.max(-1,Math.min(1,r))};
}
export function prepareMulti(type,rows){
  if(!multiTypes.includes(type)||!Array.isArray(rows)||rows.length>5000)throw Error("Invalid multi-series workload");
  assertCompatibleChartRows(rows,{matrix:true});
  const products=[...new Set(rows.map(r=>r.dimensions?.product_id))].sort(),times=[...new Set(rows.map(r=>r.period?.from))].sort();
  if(products.length>8||times.length>60)throw Error("Multi-series limits: 8 products, 60 timestamps");
  if(rows.length&&type!=="grouped-bar"&&products.length<2)throw Error("Select all products or at least two compatible products");
  const entries=new Map(),ends=new Map(),signature=new Set();
  for(const r of rows){
    const c=Object.hasOwn(channels,r.source?.channel_id)?channels[r.source.channel_id]:null;
    const from=r.period?.from,to=r.period?.to,duration=Date.parse(to)-Date.parse(from),p=r.dimensions?.product_id;
    if(!c||r.authorization_context!=="fixture-only"||c.source!==r.source.source_id||c.metric!==r.metric_id||c.unit!==r.unit||
      typeof p!=="string"||!p||typeof from!=="string"||typeof to!=="string"||!from.endsWith("Z")||!to.endsWith("Z")||!Number.isFinite(duration)||duration<=0||
      !["closed","corrected","provisional"].includes(r.day_status)||
      (r.value!==null&&(!Number.isFinite(r.value)||r.value<0||!["confirmed","provisional"].includes(r.quality)||!Number.isFinite(r.coverage)||r.coverage<=0||r.coverage>1)))throw Error("Invalid multi-series observation");
    if(![r.definition_version,r.grain,r.source.mapping_version,r.source.rule_version].every(v=>typeof v==="string"&&v.trim()))throw Error("Missing multi-series semantics");
    signature.add(JSON.stringify([duration,r.definition_version,r.grain,r.source.mapping_version,r.source.rule_version]));
    const key=JSON.stringify([p,from]);
    if(entries.has(key)||(ends.has(from)&&ends.get(from)!==to))throw Error("Duplicate or misaligned observation");
    ends.set(from,to);entries.set(key,r);
  }
  if(signature.size>1)throw Error("Different periods or definitions");
  const series=products.map(name=>({name,points:times.map(from=>{
    const r=entries.get(JSON.stringify([name,from]));
    return {value:r?.value??null,present:Boolean(r),provisional:r?.day_status==="provisional"};
  })}));
  const ranges=times.map((from,i)=>{
    const values=series.map(s=>s.points[i].value);
    return values.length&&values.every(v=>v!==null)?{from,min:Math.min(...values),max:Math.max(...values)}:{from,min:null,max:null};
  });
  if(stackTypes.has(type)&&rows.some(r=>r.source.channel_id!=="POLL"||r.unit!=="process"))throw Error("Stacked examples require POLL process counts, not license capacity");
  const percent=type==="stacked-percent-bar"||type==="stacked-percent-line";
  const stacks=stackTypes.has(type)?times.map((from,i)=>{const v=series.map(s=>s.points[i].value);if(!v.length||v.some(x=>x===null))return null;const sum=v.reduce((a,b)=>a+b,0);if(percent&&sum===0)return null;let cumulative=0;return {sum,segments:v.map(value=>{const low=cumulative,high=cumulative+=percent?100*value/sum:value;return {low,high,value}})}}):null;
  const correlation=type==="product-correlation"?series.map(a=>series.map(b=>pairedCorrelation(a.points.map(p=>p.value),b.points.map(p=>p.value)))):null;
  return {type,times,series,ranges,correlation,stacks,known:rows.filter(r=>r.value!==null).length,unknown:rows.filter(r=>r.value===null).length,
    absent:products.length*times.length-rows.length,provisional:rows.filter(r=>r.day_status==="provisional").length};
}
export function drawMulti(ctx,width,height,m,settings,{fg,line,unit,tr}){
  const label=(ru,en)=>tr("date")==="Дата"?ru:en;
  const palette=[settings.color,"#e6a04c","#8b83e4","#58a778","#dd748c","#4b93df","#b99665","#8b9eaa"];
  const left=48,right=width-16,top=24,bottom=height-42,w=right-left,h=bottom-top;
  if(m.type==="product-correlation"){
    const n=m.series.length,size=Math.min((width-150)/Math.max(1,n),(height-52)/Math.max(1,n)),x0=135,y0=22;
    const short=name=>name.length>18?name.slice(0,17)+"…":name;
    ctx.fillStyle=fg;
    m.series.forEach((s,i)=>{ctx.fillText(String(i+1),x0+(i+.5)*size-4,15);ctx.fillText((i+1)+" "+short(s.name),2,y0+(i+.5)*size+4)});
    m.correlation.forEach((row,i)=>row.forEach((cell,j)=>{
      const x=x0+j*size,y=y0+i*size,v=cell.value;
      ctx.fillStyle=v===null?line:v>=0?"#258f88"+Math.round(55+200*v).toString(16).padStart(2,"0"):"#c86853"+Math.round(55-200*v).toString(16).padStart(2,"0");
      ctx.fillRect(x+1,y+1,Math.max(1,size-2),Math.max(1,size-2));ctx.fillStyle=fg;
      ctx.fillText(v===null?"—":v.toFixed(2),x+3,y+Math.min(size-3,15));
      if(size>=30)ctx.fillText("n="+cell.n,x+3,y+Math.min(size-3,29));
    }));
    return {legend:[],text:label("Парная корреляция Пирсона; не причинность. Только совпадающие известные периоды; n≥3, постоянные ряды и менее трёх пар — без коэффициента.","Pairwise Pearson correlation; not causation. Matched known periods only; n≥3, constant series and insufficient samples have no coefficient.")+" · "+m.series.map((s,i)=>(i+1)+": "+s.name).join(" · ")+" · "+label("Коэффициенты и количество пар по ячейкам","Coefficients and pair counts by cell")+": "+m.correlation.map(row=>row.map(c=>(c.value===null?"—":c.value.toFixed(3))+" (n="+c.n+")").join(",")).join("; ")};
  }
  if(stackTypes.has(m.type)){
    const percent=m.type.startsWith("stacked-percent"),max=percent?100:Math.max(1,...m.stacks.map(s=>s?.sum??0)),slot=w/Math.max(1,m.times.length),x=i=>left+(i+.5)*slot,y=v=>bottom-h*v/max;
    ctx.fillStyle=fg;ctx.strokeStyle=line;for(let i=0;i<=4;i++){const yy=y(max*i/4);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(Number((max*i/4).toPrecision(4))+(percent?"%":""),2,yy+4)}
    if(m.type.endsWith("bar")){const bw=Math.min(38,slot*.72);m.stacks.forEach((s,i)=>{if(!s)return;s.segments.forEach((v,j)=>{ctx.fillStyle=palette[j];ctx.fillRect(x(i)-bw/2,y(v.high),bw,Math.max(0,y(v.low)-y(v.high)))})})}
    else {m.series.forEach((_,j)=>{let seg=[];const flush=()=>{if(!seg.length)return;ctx.strokeStyle=palette[j];ctx.fillStyle=palette[j]+"88";ctx.beginPath();seg.forEach(([i,v],k)=>k?ctx.lineTo(x(i),y(v.high)):ctx.moveTo(x(i),y(v.high)));if(m.type==="stacked-area"){for(const [i,v] of [...seg].reverse())ctx.lineTo(x(i),y(v.low));ctx.closePath();ctx.fill()}ctx.stroke();if(seg.length===1){const [i,v]=seg[0];ctx.fillStyle=palette[j];ctx.fillRect(x(i)-2,y(v.high)-2,4,4)}seg=[]};m.stacks.forEach((s,i)=>{if(!s)flush();else seg.push([i,s.segments[j]])});flush()})}
    ctx.fillStyle=fg;ctx.fillText(settings.yLabel||(percent?"%":unit),left,13);ctx.fillText(settings.xLabel||tr("date"),left,height-5);
    m.times.forEach((time,i)=>{if(m.series.some(s=>s.points[i].provisional))ctx.fillText("◇",x(i)-4,bottom+30);if(i%Math.max(1,Math.ceil(m.times.length/7))===0||i===m.times.length-1)ctx.fillText(time.slice(5,10),x(i)-14,bottom+16)});
    return {legend:settings.legend?m.series.map((s,i)=>({name:s.name,color:palette[i]})):[],text:label("Сумма наблюдаемых процессов по ПО (не уникальные пользователи и не лицензии). Неполные периоды и нулевой знаменатель для процентов пропущены.","Sum of observed processes by software (not unique users or licenses). Incomplete periods and zero denominators for percentages omitted.")+" · "+m.stacks.filter(Boolean).length+"/"+m.times.length+" · "+m.series.map(s=>s.name).join(" · ")};
  }
  const max=Math.max(1,...m.series.flatMap(s=>s.points.map(p=>p.value??0))),slot=w/Math.max(1,m.times.length),x=i=>left+(i+.5)*slot,y=v=>bottom-h*v/max;
  const fmt=v=>Number(v.toPrecision(4)).toString();
  ctx.fillStyle=fg;ctx.strokeStyle=line;
  for(let i=0;i<=4;i++){const yy=y(max*i/4);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(fmt(max*i/4),2,yy+4)}
  if(m.type==="product-range"){
    let segment=[];
    const flush=()=>{if(!segment.length)return;ctx.fillStyle=settings.color+"55";ctx.strokeStyle=settings.color;ctx.beginPath();
      segment.forEach(([i,r],j)=>j?ctx.lineTo(x(i),y(r.max)):ctx.moveTo(x(i),y(r.max)));
      for(const [i,r] of [...segment].reverse())ctx.lineTo(x(i),y(r.min));ctx.closePath();ctx.fill();ctx.stroke();
      if(segment.length===1){const [i,r]=segment[0];ctx.beginPath();ctx.moveTo(x(i),y(r.min));ctx.lineTo(x(i),y(r.max));ctx.stroke();ctx.fillRect(x(i)-2,y(r.max),4,3)}segment=[]};
    m.ranges.forEach((r,i)=>{if(r.min===null)flush();else segment.push([i,r])});flush();
  }else{
    m.series.forEach((s,j)=>{
      ctx.fillStyle=palette[j];ctx.strokeStyle=palette[j];ctx.lineWidth=2;
      if(m.type==="grouped-bar"||j===0){
        const bw=Math.min(24,slot*.8/(m.type==="grouped-bar"?m.series.length:1)),offset=m.type==="grouped-bar"?(j-(m.series.length-1)/2)*bw:0;
        s.points.forEach((p,i)=>{if(p.value!==null){const xx=x(i)+offset-bw/2;ctx.fillRect(xx,y(p.value),Math.max(1,bw-1),Math.max(1,bottom-y(p.value)));if(p.provisional){ctx.strokeStyle=fg;ctx.strokeRect(xx,y(p.value),Math.max(1,bw-1),Math.max(1,bottom-y(p.value)));ctx.strokeStyle=palette[j]}}});
      }else{
        let previous=false;ctx.beginPath();s.points.forEach((p,i)=>{if(p.value===null){previous=false;return}if(previous)ctx.lineTo(x(i),y(p.value));else ctx.moveTo(x(i),y(p.value));previous=true});ctx.stroke();
        s.points.forEach((p,i)=>{if(p.value!==null){ctx.beginPath();ctx.arc(x(i),y(p.value),p.provisional?4:2.5,0,Math.PI*2);if(p.provisional)ctx.stroke();else ctx.fill()}});
      }
    });
  }
  ctx.fillStyle=fg;ctx.fillText(settings.yLabel||unit,left,13);ctx.fillText(settings.xLabel||tr("date"),left,height-5);
  m.times.forEach((time,i)=>{if(m.series.some(s=>s.points[i].provisional)){ctx.fillStyle=fg;ctx.fillText("◇",x(i)-4,bottom+30)}if(i%Math.max(1,Math.ceil(m.times.length/Math.max(1,Math.floor(w/95))))===0||i===m.times.length-1)ctx.fillText(time.slice(5,16).replace("T"," "),Math.min(right-78,x(i)-35),bottom+16)});
  const names=m.series.map((s,i)=>s.name+(m.type==="product-combo"?(i===0?" ("+label("столбцы","bars")+")":" ("+label("линия","line")+")"):""));
  // Textual mapping remains available regardless of legend toggle.
  return {legend:m.type==="product-range"?[]:m.series.map((s,i)=>({name:names[i],color:palette[i]})),
    text:label("Категории времени UTC, равные интервалы на оси","UTC timestamp categories, equally spaced on axis")+" · "+(m.type==="product-range"?label("Диапазон min–max по всем выбранным продуктам; при пропуске разрыв; не доверительный интервал","Min–max across all selected products; gaps if incomplete; not a confidence interval")+" · ":"")+names.join(" · ")+" · "+tr("known")+": "+m.known+" · "+tr("unknown")+": "+m.unknown+" · "+label("нет строки","absent")+": "+m.absent+" · "+tr("provisional")+": "+m.provisional+" (◇)"};
}
