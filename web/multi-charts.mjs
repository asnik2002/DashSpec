// Fixture-only product-aligned observations. No additive assumptions or source merging.
import {assertCompatibleChartRows,channels} from "./model.mjs";
export const multiTypes=Object.freeze(["grouped-bar","product-combo","product-range"]);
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
  return {type,times,series,ranges,known:rows.filter(r=>r.value!==null).length,unknown:rows.filter(r=>r.value===null).length,
    absent:products.length*times.length-rows.length,provisional:rows.filter(r=>r.day_status==="provisional").length};
}
export function drawMulti(ctx,width,height,m,settings,{fg,line,unit,tr}){
  const label=(ru,en)=>tr("date")==="Дата"?ru:en;
  const palette=[settings.color,"#e6a04c","#8b83e4","#58a778","#dd748c","#4b93df","#b99665","#8b9eaa"];
  const left=48,right=width-16,top=24,bottom=height-42,w=right-left,h=bottom-top;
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
