// Fixture-only exploratory statistics. No capacity, inferred sessions or alarms.
export const statisticalTypes=Object.freeze({"qq-normal":"qq","control-imr":"control","cusum":"cusum","density":"density","violin":"density","residual-time":"residual"});
const finiteBound=v=>Number.isFinite(v)&&Math.abs(v)<=1e12;
function normalCdf(x){
  // Polynomial approximation of erf; max absolute error approximately 1.5e-7.
  const z=Math.abs(x)/Math.SQRT2,t=1/(1+.3275911*z);
  const erf=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-z*z);
  return (1+(x<0?-erf:erf))/2;
}
function normalQuantile(p){
  let lo=-9,hi=9;
  for(let i=0;i<54;i++){const mid=(lo+hi)/2;if(normalCdf(mid)<p)lo=mid;else hi=mid}
  return (lo+hi)/2;
}
const average=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
export function prepareStatistics(renderer,series,settings={}){
  const kind=statisticalTypes[renderer],known=series.filter(x=>x.value!==null),values=known.map(x=>x.value);
  const base={kind,known:values.length,missing:series.length-values.length,provisional:series.filter(x=>x.status==="provisional").length};
  if(!kind||values.some(v=>!finiteBound(v)||v<0))throw Error("Statistical input exceeds numeric bound");
  if(!values.length)return {...base,empty:true};
  if(kind==="qq"){
    if(values.length<3)throw Error("Normal Q-Q requires at least three known samples");
    const sorted=[...values].sort((a,b)=>a-b);
    return {...base,points:sorted.map((value,i)=>({x:normalQuantile((i+.5)/sorted.length),y:value}))};
  }
  if(kind==="residual"){
    if(values.length<3)throw Error("Residual plot requires three known samples");
    // Least squares of observed value against elapsed UTC days, not a prediction.
    const t0=known[0].t,xs=known.map(r=>(r.t-t0)/86400000),xm=average(xs),ym=average(values);
    const denominator=xs.reduce((s,x)=>s+(x-xm)**2,0);
    if(!denominator||!Number.isFinite(denominator))throw Error("Distinct time observations required");
    const slope=xs.reduce((s,x,i)=>s+(x-xm)*(values[i]-ym),0)/denominator;
    return {...base,slope,points:known.map((r,i)=>{
      const fitted=ym+slope*(xs[i]-xm);
      return {...r,observed:r.value,fitted,value:r.value-fitted};
    })};
  }
  if(kind==="control"||kind==="cusum"){
    if(base.missing||values.length<3)throw Error("Ordered statistics require at least three complete observations");
    // Require equal time spacing; never bridge an absent time bucket.
    const dt=series[1].t-series[0].t;
    if(dt<=0||series.some((p,i)=>i&&p.t-series[i-1].t!==dt))throw Error("Equal observation intervals required");
    if(kind==="control"){
      const center=average(values),mr=average(values.slice(1).map((v,i)=>Math.abs(v-values[i]))),sigma=mr/1.128;
      const lower=center-3*sigma,upper=center+3*sigma;
      return {...base,center,lower,upper,points:series.map(p=>({...p,outside:p.value<lower||p.value>upper}))};
    }
    const target=settings.cusumTarget;
    if(!finiteBound(target)||target<0)throw Error("Explicit nonnegative CUSUM target required");
    let cumulative=0;
    return {...base,target,points:series.map(p=>({...p,value:cumulative+=p.value-target}))};
  }
  if(values.length<2||values.length>512)throw Error("Density requires 2–512 known samples");
  const mean=average(values),sd=Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/(values.length-1));
  const bandwidth=settings.densityBandwidth??1.06*sd*values.length**(-.2);
  if(!finiteBound(bandwidth)||bandwidth<=0||bandwidth<1e-9)throw Error("Positive bandwidth required for constant or narrow samples");
  const min=Math.min(...values)-3*bandwidth,max=Math.max(...values)+3*bandwidth;
  if(!(max>min)||values.some(v=>v+bandwidth===v))throw Error("Bandwidth below numeric precision");
  const grid=[...new Set([...Array.from({length:129},(_,i)=>min+(max-min)*i/128),...values])].sort((a,b)=>a-b);
  const points=grid.map(x=>{
    // Gaussian KDE on real line; negative x support is model only, not an observation.
    const y=values.reduce((s,v)=>s+Math.exp(-.5*((x-v)/bandwidth)**2),0)/(values.length*bandwidth*Math.sqrt(2*Math.PI));
    return {x,y};
  });
  return {...base,bandwidth,points};
}
export function drawStatistics(ctx,width,height,renderer,model,settings,{fg,line,unit,tr}){
  if(model.empty)return tr("unknown");
  const left=64,right=width-24,top=34,bottom=height-43,w=right-left,h=bottom-top;
  const short=v=>String(Number(v.toPrecision(5)));
  const text=(v,x,y)=>{ctx.fillStyle=fg;ctx.fillText(String(v),x,y)};
  const segment=(x1,y1,x2,y2,c=line)=>{ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()};
  const dot=(x,y,c=settings.color)=>{ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,3.5,0,2*Math.PI);ctx.fill()};
  const axes=(x,y)=>{segment(left,top,left,bottom);segment(left,bottom,right,bottom);text(settings.xLabel||x,left,height-5);text(settings.yLabel||y,left,16)};
  const flags=()=>tr("unknown")+": "+model.missing+" · "+tr("provisional")+": "+model.provisional;
  const bounds=xs=>{const a=Math.min(...xs),b=Math.max(...xs);return a===b?[a-1,b+1]:[a,b]};
  const scale=(v,a,b)=> (v-a)/(b-a);
  if(model.kind==="qq"){
    const [xmin,xmax]=bounds(model.points.map(p=>p.x)),[ymin,ymax]=bounds(model.points.map(p=>p.y));
    axes(tr("normalQuantile"),unit);
    model.points.forEach(p=>dot(left+w*scale(p.x,xmin,xmax),bottom-h*scale(p.y,ymin,ymax)));
    text(short(xmin),left,bottom+17);text(short(xmax),right-40,bottom+17);text(short(ymin),5,bottom);text(short(ymax),5,top);
    return tr("normalQuantile")+" · "+model.points.map(p=>short(p.x)+": "+short(p.y)).join(" · ")+" · "+flags();
  }
  if(model.kind==="density"){
    const xmin=model.points[0].x,xmax=model.points.at(-1).x,ymax=Math.max(...model.points.map(p=>p.y)),mid=(top+bottom)/2;
    const x=p=>left+w*scale(p.x,xmin,xmax),dy=p=>p.y/ymax;
    axes(unit,tr("modeledDensity"));
    if(renderer==="violin"){
      ctx.fillStyle=settings.color;ctx.beginPath();
      model.points.forEach((p,i)=>i?ctx.lineTo(x(p),mid-dy(p)*h/2):ctx.moveTo(x(p),mid-dy(p)*h/2));
      [...model.points].reverse().forEach(p=>ctx.lineTo(x(p),mid+dy(p)*h/2));ctx.closePath();ctx.fill();
    }else for(let i=1;i<model.points.length;i++){const a=model.points[i-1],b=model.points[i];segment(x(a),bottom-h*dy(a),x(b),bottom-h*dy(b),settings.color)}
    text(short(xmin),left,bottom+17);text(short(xmax),right-40,bottom+17);text(tr("bandwidth")+": "+short(model.bandwidth),left,top-5);
    return tr("modeledDensity")+" · "+tr("bandwidth")+": "+short(model.bandwidth)+" · "+flags();
  }
  if(model.kind==="residual"){
    const values=model.points.map(p=>p.value),[min,max]=bounds([...values,0]),t0=model.points[0].t,t1=model.points.at(-1).t;
    axes(tr("date")+" (UTC)",tr("residual")+" ("+unit+")");
    const y=v=>bottom-h*scale(v,min,max);
    segment(left,y(0),right,y(0));
    model.points.forEach(p=>dot(left+w*scale(p.t,t0,t1),y(p.value)));
    text(model.points[0].day,left,bottom+17);text(model.points.at(-1).day,right-80,bottom+17);
    text(short(min),5,bottom);text(short(max),5,top);
    return tr("residual")+" · "+tr("retrospectiveFit")+" · "+model.points.map(p=>p.day+": "+short(p.value)).join(" · ")+" · "+flags();
  }
  const control=model.kind==="control",values=model.points.map(p=>p.value);
  const [min,max]=bounds([...values,...(control?[model.lower,model.center,model.upper]:[0])]);
  const y=v=>bottom-h*scale(v,min,max),x=i=>left+w*i/(values.length-1);
  axes(tr("date")+" (UTC)",control?unit:tr("cumulativeDeviation")+" ("+unit+")");
  const lines=control?[[model.lower,"LCL"],[model.center,"CL"],[model.upper,"UCL"]]:[[0,"0"]];
  for(const [v,label] of lines){segment(left,y(v),right,y(v));text(label+" "+short(v),left+4,y(v)-3)}
  model.points.forEach((p,i)=>{if(i)segment(x(i-1),y(values[i-1]),x(i),y(p.value),settings.color);dot(x(i),y(p.value),p.outside?fg:settings.color)});
  text(model.points[0].day,left,bottom+17);text(model.points.at(-1).day,right-80,bottom+17);
  return (control?tr("retrospectiveIMR")+" · "+lines.map(([v,label])=>label+" "+short(v)).join(" · "):tr("cusumTarget")+": "+short(model.target))+" · "+values.map(short).join(" · ")+" · "+flags();
}
