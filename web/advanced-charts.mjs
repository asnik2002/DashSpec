// Original offline renderer presets. These consume actual fixture observations;
// no fabricated duration, capacity, OHLC, hierarchical or geographic data.
import {statisticalTypes,prepareStatistics,drawStatistics} from "./statistical-charts.mjs";
export const advancedTypes=Object.freeze({
  ...statisticalTypes,
  "pie":"frequency","doughnut":"frequency","pareto":"frequency",
  "polar-area":"frequency","polar-bar":"frequency","radial-bar":"frequency",
  "treemap":"frequency","pictorial":"frequency","stem-leaf":"stem",
  "scatter-time":"time","strip":"distribution","jitter":"distribution","beeswarm":"distribution",
  "slope":"endpoints","dumbbell":"endpoints","waterfall":"change",
  "calendar":"calendar","timeline":"time"
});
const DAY=86400000;
const utcDate=t=>new Date(t).toISOString().slice(0,10);
export function prepareAdvanced(renderer,rows,settings={}){
  if(!Object.hasOwn(advancedTypes,renderer)||!Array.isArray(rows)||rows.length>5000)throw Error("Unsupported chart workload");
  const series=rows.map(r=>{
    const t=Date.parse(r.period?.from);
    if(!Number.isFinite(t)||!(r.value===null||(Number.isFinite(r.value)&&r.value>=0)))throw Error("Invalid observation");
    return {t,value:r.value,day:utcDate(t),status:r.day_status};
  }).sort((a,b)=>a.t-b.t);
  if(new Set(series.map(x=>x.t)).size!==series.length)throw Error("Multiple observations at the same time; explicit aggregation required");
  if(Object.hasOwn(statisticalTypes,renderer))return prepareStatistics(renderer,series,settings);
  const known=series.filter(x=>x.value!==null),missing=series.length-known.length;
  const base={kind:advancedTypes[renderer],known:known.length,missing,provisional:series.filter(x=>x.status==="provisional").length};
  if(!known.length)return {...base,empty:true};
  if(base.kind==="frequency"){
    const counts=new Map();for(const r of known)counts.set(r.value,(counts.get(r.value)||0)+1);
    if(counts.size>24)throw Error("Too many distinct sample values; select histogram");
    const frequencies=[...counts].map(([value,count])=>({value,count})).sort((a,b)=>renderer==="pareto"?b.count-a.count||a.value-b.value:a.value-b.value);
    if(renderer==="pictorial"&&(known.length>240||frequencies.length>12||frequencies.some(r=>r.count>100)))throw Error("Pictorial mark layout exceeds limit");
    if(renderer==="radial-bar"&&frequencies.length>12)throw Error("Radial ring layout exceeds limit");
    let cumulative=0;
    return {...base,frequencies:frequencies.map(r=>({...r,fraction:r.count/known.length,cumulative:(cumulative+=r.count)/known.length}))};
  }
  if(base.kind==="stem"){
    if(known.length>200||known.some(r=>!Number.isSafeInteger(r.value)||r.value>1000000))throw Error("Stem-and-leaf requires bounded integer samples");
    const groups=new Map();
    for(const r of known){const stem=Math.floor(r.value/10);if(!groups.has(stem))groups.set(stem,[]);groups.get(stem).push(r.value%10)}
    const stems=[...groups].sort((a,b)=>a[0]-b[0]).map(([stem,leaves])=>({stem,leaves:leaves.sort((a,b)=>a-b)}));
    if(stems.length>12||stems.some(r=>r.leaves.length>20))throw Error("Stem-and-leaf layout exceeds limit");
    return {...base,stems};
  }
  if(base.kind==="endpoints"){
    if(series.length<2||series[0].value===null||series.at(-1).value===null)throw Error("Both observed endpoints required");
    return {...base,first:series[0],last:series.at(-1),delta:series.at(-1).value-series[0].value};
  }
  if(base.kind==="change"){
    if(missing||series.length<2)throw Error("Complete ordered observations required for change waterfall");
    return {...base,steps:[{day:series[0].day,from:0,to:series[0].value,kind:"initial"},
      ...series.slice(1).map((r,i)=>({day:r.day,from:series[i].value,to:r.value,kind:"change"}))]};
  }
  if(base.kind==="calendar"){
    const days=new Set(series.map(r=>r.day));
    if(days.size!==series.length)throw Error("Multiple observations per day; explicit daily aggregation required");
    const start=Date.parse(series[0].day+"T00:00:00Z"),end=Date.parse(series.at(-1).day+"T00:00:00Z");
    if((end-start)/DAY>365)throw Error("Calendar range exceeds 366 days");
    const monday=start-((new Date(start).getUTCDay()+6)%7)*DAY;
    const byDay=new Map(series.map(r=>[r.day,r]));
    const cells=[];for(let t=monday;t<=end;t+=DAY){
      const d=utcDate(t),r=byDay.get(d),i=(t-monday)/DAY;
      cells.push({day:d,week:Math.floor(i/7),weekday:i%7,value:r?.value??null,present:Boolean(r),status:r?.status??null});
    }
    return {...base,cells};
  }
  // Jiggle only the categorical vertical position, never the measured x value.
  if(base.kind==="distribution"){
    if(renderer==="beeswarm"&&known.length>150)throw Error("Beeswarm supports up to 150 known samples");
    const occurrences=new Map();
    return {...base,points:known.map(r=>{const n=occurrences.get(r.value)||0;occurrences.set(r.value,n+1);
      return {...r,offset:renderer==="jitter"?((n===0?0:(n%2?1:-1)*Math.ceil(n/2))):0}})};
  }
  return {...base,points:series};
}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function palette(hex,i){
  const rgb=[1,3,5].map(n=>parseInt(hex.slice(n,n+2),16)/255);
  const max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;
  let h=d===0?0:max===rgb[0]?60*((rgb[1]-rgb[2])/d%6):max===rgb[1]?60*((rgb[2]-rgb[0])/d+2):60*((rgb[0]-rgb[1])/d+4);
  return "hsl("+((h+360+i*137.508)%360)+" 65% 52%)";
}
// Deterministic screen-space layout: move only the categorical y position.
// If the viewport cannot hold every observation, reject rather than overlap or sample.
export function layoutBeeswarm(points,width,height,radius=3){
  if(!Array.isArray(points)||points.length>150||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<2*radius||radius<=0||points.some(p=>!Number.isFinite(p.value)||p.value<0))throw Error("Invalid beeswarm layout");
  const max=Math.max(1,...points.map(p=>p.value)),gap=2*radius+1,limit=Math.floor((height/2-radius)/gap);
  const placed=[];
  for(const p of [...points].sort((a,b)=>a.value-b.value||a.t-b.t)){
    const x=width*(p.value/max);let chosen=null;
    for(let level=0;level<=limit&&chosen===null;level++)for(const sign of level===0?[1]:[1,-1]){
      const y=level*gap*sign;
      if(placed.every(q=>Math.hypot(x-q.x,y-q.y)>=gap-1e-8)){chosen=y;break}
    }
    if(chosen===null)throw Error("Beeswarm layout exceeds viewport; increase chart height or filter samples");
    placed.push({...p,x,y:chosen});
  }
  return placed;
}
export function drawAdvanced(ctx,width,height,renderer,model,settings,{fg,line,unit,tr}){
  if(Object.hasOwn(statisticalTypes,renderer))return drawStatistics(ctx,width,height,renderer,model,settings,{fg,line,unit,tr});
  if(model.empty)return tr("unknown");
  const left=58,right=width-22,top=32,bottom=height-45,w=right-left,h=bottom-top;
  const color=settings.color,short=v=>String(Number(v.toPrecision(5)));
  const text=(s,x,y)=>{ctx.fillStyle=fg;ctx.fillText(String(s),x,y)};
  const segment=(a,b,c,d,stroke=line)=>{ctx.strokeStyle=stroke;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke()};
  const dot=(x,y,c=color,r=4)=>{ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()};
  const axis=(a,b)=>{segment(left,top,left,bottom);segment(left,bottom,right,bottom);text(settings.xLabel||a,left,height-5);text(settings.yLabel||b,left,16)};
  const flags=()=>tr("unknown")+": "+model.missing+" · "+tr("provisional")+": "+model.provisional;
  if(model.kind==="frequency"){
    const freqs=model.frequencies,n=freqs.length;
    const max=Math.max(...freqs.map(r=>r.count));
    if(renderer==="polar-area"||renderer==="polar-bar"){
      const cx=width*.38,cy=height*.48,R=Math.min(width*.23,height*.37);
      freqs.forEach((v,i)=>{
        const a=-Math.PI/2+i*2*Math.PI/n,b=a+2*Math.PI/n,
          r=R*(renderer==="polar-area"?Math.sqrt(v.count/max):v.count/max),
          gap=renderer==="polar-bar"?(b-a)*.09:0;
        ctx.fillStyle=palette(color,i);ctx.beginPath();ctx.moveTo(cx,cy);
        ctx.arc(cx,cy,r,a+gap,b-gap);ctx.closePath();ctx.fill();
      });
      if(settings.legend)freqs.slice(0,10).forEach((v,i)=>{const x=width*.67,y=30+i*22;ctx.fillStyle=palette(color,i);ctx.fillRect(x,y-9,9,9);text(short(v.value)+": "+v.count,x+14,y)});
      text(tr(renderer==="polar-area"?"frequencyArea":"frequencyRadius"),left,16);
    }else if(renderer==="treemap"){
      let x=left;
      freqs.forEach((v,i)=>{const ww=w*v.fraction;ctx.fillStyle=palette(color,i);ctx.fillRect(x,top,ww,h);ctx.strokeStyle=line;ctx.strokeRect(x,top,ww,h);
        if(ww>65)text(short(v.value)+": "+v.count,x+4,top+20);x+=ww});
      text(tr("frequencyArea"),left,16);
    }else if(renderer==="radial-bar"){
      const cx=width*.38,cy=height*.48,R=Math.min(width*.23,height*.37),step=R/(n+1);
      freqs.forEach((v,i)=>{const r=step*(i+1);ctx.lineWidth=step*.75;ctx.strokeStyle=line;ctx.beginPath();ctx.arc(cx,cy,r,0,2*Math.PI);ctx.stroke();
        ctx.strokeStyle=palette(color,i);ctx.beginPath();ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+2*Math.PI*v.count/max);ctx.stroke()});
      ctx.lineWidth=1;
      if(settings.legend)freqs.slice(0,10).forEach((v,i)=>{const x=width*.67,y=30+i*22;ctx.fillStyle=palette(color,i);ctx.fillRect(x,y-9,9,9);text(short(v.value)+": "+v.count,x+14,y)});
      text(tr("frequencyArc")+" · max "+max,left,16);
    }else if(renderer==="pictorial"){
      const rowH=h/n,spacing=(w-60)/max,r=Math.min(5,spacing*.4,rowH*.3);
      freqs.forEach((v,i)=>{const y=top+(i+.5)*rowH;text(short(v.value),left-46,y+4);
        for(let j=0;j<v.count;j++)dot(left+(j+.5)*spacing,y,color,r);text(v.count,right-35,y+4)});
      text(tr("sampleFrequency"),left,16);
    }else if(renderer==="pareto"){
      axis(tr("value")+" ("+unit+")",tr("frequency"));
      const max=Math.max(...freqs.map(r=>r.count)),bw=w/n;
      let prev=null;freqs.forEach((r,i)=>{
        const x=left+bw*(i+.5),y=bottom-h*r.cumulative;
        ctx.fillStyle=color;ctx.fillRect(x-bw*.32,bottom-h*r.count/max,bw*.64,h*r.count/max);
        if(prev)segment(prev[0],prev[1],x,y,fg);dot(x,y,fg,3);prev=[x,y];
        if(i%Math.max(1,Math.ceil(n/6))===0)text(short(r.value),x-10,bottom+17);
      });text(max,4,top+4);text("0",4,bottom+4);text("100%",right-30,top-8);
    }else{
      const cx=width*.38,cy=height*.48,r=Math.min(width*.23,height*.37),inner=renderer==="doughnut"?r*.52:0;
      let start=-Math.PI/2;
      freqs.forEach((v,i)=>{
        const end=start+v.fraction*2*Math.PI;ctx.fillStyle=palette(color,i);ctx.beginPath();
        if(!inner)ctx.moveTo(cx,cy);
        ctx.arc(cx,cy,r,start,end);
        if(inner)ctx.arc(cx,cy,inner,end,start,true);else ctx.lineTo(cx,cy);
        ctx.closePath();ctx.fill();start=end;
      });
      if(settings.legend)freqs.slice(0,10).forEach((v,i)=>{const x=width*.67,y=30+i*22;ctx.fillStyle=palette(color,i);ctx.fillRect(x,y-9,9,9);text(short(v.value)+": "+v.count,x+14,y)});
      text(tr("sampleFrequency"),left,16);
    }
    return tr("sampleFrequency")+" · "+freqs.map(r=>short(r.value)+": "+r.count+" ("+short(r.fraction*100)+"%)").join(" · ")+" · "+flags();
  }
  if(model.kind==="stem"){
    text(tr("value")+" ("+unit+") · "+tr("stemKey"),left,16);
    const rowH=h/model.stems.length;
    model.stems.forEach((r,i)=>{const y=top+(i+.5)*rowH; text(r.stem,left,y);segment(left+45,y-12,left+45,y+4);ctx.fillStyle=fg;ctx.fillText(r.leaves.join(" "),left+55,y,Math.max(1,w-55))});
    return model.stems.map(r=>r.stem+" | "+r.leaves.join(" ")).join(" · ")+" · "+flags();
  }
  if(model.kind==="calendar"){
    const weeks=model.cells.at(-1).week+1,sz=Math.max(1,Math.min(24,(w-4)/weeks,(h-4)/7));
    const max=Math.max(1,...model.cells.filter(c=>c.value!==null).map(c=>c.value));
    for(const c of model.cells){const x=left+c.week*sz,y=top+c.weekday*sz;if(!c.present)continue;
      ctx.fillStyle=c.value===null?line:color+Math.round(30+225*c.value/max).toString(16).padStart(2,"0");
      ctx.fillRect(x,y,Math.max(1,sz-2),Math.max(1,sz-2));
      if(c.status==="provisional"){ctx.strokeStyle=fg;ctx.strokeRect(x,y,Math.max(1,sz-2),Math.max(1,sz-2))}
    }
    text(model.cells[0].day,left,bottom+16);text(model.cells.at(-1).day,Math.max(left,right-82),bottom+33);
    text(tr("date")+" (UTC) · "+unit,left,16);
    return model.cells.filter(c=>c.present).map(c=>c.day+": "+(c.value===null?tr("unknown"):short(c.value))).join(" · ")+" · "+tr("absentDays")+": "+model.cells.filter(c=>!c.present).length+" · "+flags();
  }
  if(model.kind==="endpoints"){
    const {first,last}=model,max=Math.max(1,first.value,last.value);
    if(renderer==="dumbbell"){
      axis(unit,tr("endpoints"));const x=v=>left+w*v/max,y=(top+bottom)/2;
      segment(x(first.value),y,x(last.value),y,color);dot(x(first.value),y,fg,6);dot(x(last.value),y,color,4);
      text(short(first.value),clamp(x(first.value)-15,left,right-30),y-13);text(short(last.value),clamp(x(last.value)-15,left,right-30),y+20);
    }else{
      axis(tr("date"),unit);const y=v=>bottom-h*v/max;
      segment(left+10,y(first.value),right-10,y(last.value),color);dot(left+10,y(first.value),fg);dot(right-10,y(last.value));
      text(short(first.value),left+15,y(first.value)-8);text(short(last.value),right-45,y(last.value)-8);
      text(first.day,left,bottom+18);text(last.day,right-77,bottom+18);
    }
    text(tr("endpoints"),left+4,top-4);
    return first.day+": "+short(first.value)+" → "+last.day+": "+short(last.value)+" · Δ "+short(model.delta)+" · "+flags();
  }
  if(model.kind==="change"){
    axis(tr("date"),unit);const max=Math.max(1,...model.steps.flatMap(r=>[r.from,r.to])),bw=w/model.steps.length,y=v=>bottom-h*v/max;
    model.steps.forEach((r,i)=>{const x=left+i*bw,high=Math.max(r.from,r.to),low=Math.min(r.from,r.to);
      ctx.fillStyle=r.to>=r.from?color:fg;ctx.fillRect(x+bw*.18,y(high),bw*.64,Math.max(1,y(low)-y(high)));
      if(i<model.steps.length-1)segment(x+bw*.82,y(r.to),x+bw*1.18,y(r.to));if(i%Math.max(1,Math.ceil(model.steps.length/6))===0)text(r.day.slice(5),x,bottom+18);
    });text(max,4,top+4);text(0,4,bottom+4);
    return model.steps.map(r=>r.day+": "+short(r.from)+" → "+short(r.to)).join(" · ")+" · "+flags();
  }
  if(model.kind==="distribution"){
    axis(unit,tr("sampleFrequency"));const max=Math.max(1,...model.points.map(p=>p.value)),mid=(top+bottom)/2;
    if(renderer==="beeswarm")layoutBeeswarm(model.points,w,h).forEach(p=>dot(left+p.x,mid+p.y,color,3));
    else model.points.forEach(p=>dot(left+w*p.value/max,mid+clamp(p.offset*7,-h/2+5,h/2-5)));
    text(0,left,bottom+18);text(short(max),right-30,bottom+18);
    return model.points.map(p=>short(p.value)).join(" · ")+" · "+flags();
  }
  axis(tr("date")+" (UTC)",renderer==="timeline"?tr("observations"):unit);
  const t0=model.points[0].t,t1=model.points.at(-1).t,max=Math.max(1,...model.points.filter(p=>p.value!==null).map(p=>p.value));
  const x=t=>t1===t0?(left+right)/2:left+w*(t-t0)/(t1-t0),mid=(top+bottom)/2;
  if(renderer==="timeline")segment(left,mid,right,mid);
  for(const p of model.points){if(p.value!==null)dot(x(p.t),renderer==="timeline"?mid:bottom-h*p.value/max,p.status==="provisional"?fg:color)}
  text(model.points[0].day,left,bottom+18);text(model.points.at(-1).day,Math.max(left,right-80),bottom+32);
  if(renderer==="scatter-time"){text(short(max),4,top+4);text(0,4,bottom+4)}
  return model.points.map(p=>new Date(p.t).toISOString()+": "+(p.value===null?tr("unknown"):short(p.value))).join(" · ")+" · "+flags();
}
