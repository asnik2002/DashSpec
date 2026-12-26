// Independent technical datasets. Never interpret POLL counts as OHLC, geometry, schedules or confidence intervals.
const fields={
 funnel:"stage value",sankey:"source target weight",candlestick:"time open high low close",ohlc:"time open high low close",
 effect:"x y value",bar3d:"x y z",scatter3d:"x y z",surface3d:"x y z",map:"region polygon value",geoscatter:"longitude latitude value",geolines:"origin destination",geoheat:"longitude latitude value",
 gantt:"entity start end",project:"entity start end progress",kagi:"time value",pointfigure:"time value",forest:"label estimate lower upper",cohort:"group age size retained",cartogram:"region polygon value",flowmap:"origin destination weight",geohex:"longitude latitude value",bland:"a b"
};
export const specialFields=Object.freeze(Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,Object.freeze(v.split(" "))])));
export const specialIds=Object.freeze({c20:"funnel",c25:"sankey",c26:"candlestick",c31:"effect",c35:"bar3d",c41:"scatter3d",c43:"map",c44:"geoscatter",c45:"geolines",c46:"geoheat",c53:"ohlc",c56:"gantt",c58:"surface3d",c76:"kagi",c77:"pointfigure",c94:"project",c104:"forest",c106:"cohort",c113:"cartogram",c114:"flowmap",c115:"bland",c118:"geohex"});
const finite=n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=1e12;
const label=s=>typeof s==="string"&&s.trim().length>0&&s.length<=120;
const point=p=>Array.isArray(p)&&p.length===2&&p.every(finite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const must=(v,msg)=>{if(!v)throw Error(msg)};
const extent=a=>{const l=Math.min(...a),h=Math.max(...a);return l===h?[l-1,h+1]:[l,h]};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
export function prepareSpecial(type,rows,{threshold=2,reversalBoxes=3}={}){
 must(Object.hasOwn(specialFields,type)&&Array.isArray(rows)&&rows.length>0&&rows.length<=2000,"Typed dataset required (1–2000 rows)");
 for(const r of rows){must(r&&specialFields[type].every(k=>Object.hasOwn(r,k)),"Required field missing");
  for(const k of specialFields[type]){const v=r[k];must(["stage","source","target","region","entity","label","group"].includes(k)?label(v):k==="polygon"?Array.isArray(v)&&v.length>=3&&v.length<=200&&v.every(point):["origin","destination"].includes(k)?point(v):finite(v),"Invalid "+k)}
  if(["candlestick","ohlc"].includes(type))must(r.low<=Math.min(r.open,r.close)&&r.high>=Math.max(r.open,r.close),"Invalid OHLC bounds");
  if(["gantt","project"].includes(type))must(r.end>r.start&&(type!=="project"||r.progress>=0&&r.progress<=1),"Invalid interval/progress");
  if(type==="forest")must(r.lower<=r.estimate&&r.estimate<=r.upper,"Invalid confidence interval");
  if(type==="cohort")must([r.age,r.size,r.retained].every(Number.isSafeInteger)&&r.age>=0&&r.size>0&&r.retained>=0&&r.retained<=r.size,"Invalid cohort");
  if(["geoscatter","geoheat","geohex"].includes(type))must(point([r.longitude,r.latitude])&&r.value>=0,"Invalid geography/weight");
  if(["funnel","effect","map","cartogram","bar3d"].includes(type))must(r[type==="bar3d"?"z":"value"]>=0,"Negative magnitude");
  if(["sankey","flowmap"].includes(type))must(r.weight>0,"Invalid flow weight");
 }
 const m={type,rows:structuredClone(rows)};
 if(["candlestick","ohlc","kagi","pointfigure"].includes(type)){must(rows.every((r,i)=>!i||r.time>rows[i-1].time),"Chronological samples required")}
 if(type==="funnel")must(rows.every((r,i)=>!i||r.value<=rows[i-1].value),"Funnel stages must not increase");
 if(type==="sankey"){const incoming=new Set(rows.map(r=>r.target));must(rows.every(r=>!incoming.has(r.source)),"Two-stage Sankey requires disjoint source/target nodes");}
 if(type==="surface3d"){const xs=new Set(rows.map(r=>r.x)),ys=new Set(rows.map(r=>r.y));must(xs.size>1&&ys.size>1&&xs.size*ys.size===rows.length&&new Set(rows.map(r=>r.x+","+r.y)).size===rows.length,"Complete rectangular surface required")}
 if(type==="cohort"){const keys=new Set(),sizes=new Map();for(const r of rows){const k=JSON.stringify([r.group,r.age]);must(!keys.has(k)&&(!sizes.has(r.group)||sizes.get(r.group)===r.size),"Duplicate/inconsistent cohort");keys.add(k);sizes.set(r.group,r.size)}}
 if(type==="bland"){must(rows.length>=2,"Paired samples required");m.points=rows.map(r=>({x:(r.a+r.b)/2,y:r.a-r.b}));m.bias=mean(m.points.map(p=>p.y));m.sd=Math.sqrt(m.points.reduce((s,p)=>s+(p.y-m.bias)**2,0)/(rows.length-1));m.lower=m.bias-1.96*m.sd;m.upper=m.bias+1.96*m.sd;}
 if(type==="pointfigure"){
  must(finite(threshold)&&threshold>0&&Number.isInteger(reversalBoxes)&&reversalBoxes>=1&&reversalBoxes<=10,"Invalid box size or reversal count");
  // Fixed absolute box lattice (origin zero): up columns append X, down columns append O.
  const level=v=>Math.floor(v/threshold+1e-9),anchor=level(rows[0].value),cols=[];must(Number.isSafeInteger(anchor),"Box lattice exceeds safe range");
  for(const r of rows.slice(1)){
   const v=level(r.value);must(Number.isSafeInteger(v),"Box lattice exceeds safe range");const c=cols.at(-1);
   if(!c){if(v!==anchor){const direction=Math.sign(v-anchor);cols.push({direction,firstBox:anchor+direction,lastBox:v})}continue}
   if((v-c.lastBox)*c.direction>0)c.lastBox=v;
   else if((c.lastBox-v)*c.direction>=reversalBoxes){const direction=-c.direction;cols.push({direction,firstBox:c.lastBox+direction,lastBox:v})}
  }
  const count=cols.reduce((n,c)=>n+Math.abs(c.lastBox-c.firstBox)+1,0);must(count<=10000,"Too many boxes");
  m.columns=cols.map(c=>({...c,from:c.firstBox*threshold,to:c.lastBox*threshold}));m.threshold=threshold;m.reversalBoxes=reversalBoxes;m.boxCount=count;
 }
 if(type==="kagi"){
  must(finite(threshold)&&threshold>0,"Positive reversal threshold required");const cols=[{direction:0,from:rows[0].value,to:rows[0].value}];
  for(const r of rows.slice(1)){const c=cols.at(-1),v=r.value;if(!c.direction&&Math.abs(v-c.to)>=threshold){c.direction=Math.sign(v-c.to);c.to=v}else if(c.direction&&((v-c.to)*c.direction>=0)){c.to=v}else if(c.direction&&Math.abs(v-c.to)>=threshold){cols.push({direction:-c.direction,from:c.to,to:v})}}
  // Yang/yin thickness changes at the previous swing shoulders/waists, not simply on every reversal.
  let high=null,low=null,thick=false;for(let i=0;i<cols.length;i++){const c=cols[i];if(i===0)thick=c.direction>0;if(i){const p=cols[i-1];if(p.direction>0)high=p.to;else if(p.direction<0)low=p.to}const pivot=c.direction>0?high:low,change=c.direction>0?!thick:thick;const crossed=pivot!==null&&change&&(c.direction>0?c.from<=pivot&&c.to>pivot:c.from>=pivot&&c.to<pivot);c.segments=crossed?[{from:c.from,to:pivot,thick},{from:pivot,to:c.to,thick:!thick}]:[{from:c.from,to:c.to,thick}];if(crossed)thick=!thick}
  m.columns=cols;m.threshold=threshold;
 }

 return m;
}
export function technicalFixture(type){
 const values=[18,22,20,25,28,24,19,23,30,26,28,21];
 const geo=[[-3,1,5],[-2,2,8],[-1,1,3],[1,2,9],[2,0,6],[3,-1,4],[1,-2,2],[-2,-1,7]];
 const polygons=[{region:"A",polygon:[[-4,-2],[-1,-2],[-1,2],[-4,2]],value:8},{region:"B",polygon:[[-1,-2],[2,-2],[2,2],[-1,2]],value:3},{region:"C",polygon:[[2,-2],[4,-2],[4,2],[2,2]],value:6}];
 if(type==="funnel")return [100,82,59,20].map((value,i)=>({stage:"Stage "+(i+1),value}));
 if(type==="sankey")return [{source:"A",target:"C",weight:7},{source:"A",target:"D",weight:3},{source:"B",target:"C",weight:2},{source:"B",target:"D",weight:6}];
 if(["candlestick","ohlc"].includes(type))return values.map((close,time)=>({time,open:time?values[time-1]:20,high:Math.max(close,time?values[time-1]:20)+2,low:Math.min(close,time?values[time-1]:20)-1,close}));
 if(["kagi","pointfigure"].includes(type))return values.map((value,time)=>({time,value}));
 if(type==="effect")return values.map((value,x)=>({x,y:(x*7)%11,value}));
 if(["bar3d","scatter3d","surface3d"].includes(type))return Array.from({length:16},(_,i)=>({x:i%4,y:Math.floor(i/4),z:2+((i*7)%11)}));
 if(["map","cartogram"].includes(type))return polygons;
 if(["geoscatter","geoheat","geohex"].includes(type))return geo.map(([longitude,latitude,value])=>({longitude,latitude,value}));
 if(["geolines","flowmap"].includes(type))return geo.slice(1).map(([x,y,value])=>({origin:[-3,1],destination:[x,y],weight:value}));
 if(["gantt","project"].includes(type))return Array.from({length:5},(_,i)=>({entity:"Item "+(i+1),start:i*2,end:i*2+3+(i%3),progress:i/5}));
 if(type==="forest")return values.slice(0,6).map((v,i)=>({label:"Group "+(i+1),estimate:(v-23)/5,lower:(v-23)/5-.5-i*.1,upper:(v-23)/5+.6+i*.1}));
 if(type==="cohort")return Array.from({length:24},(_,i)=>{let g=Math.floor(i/6),age=i%6;return {group:"Group "+(g+1),age,size:100,retained:100-age*(8+g)}});
 if(type==="bland")return values.map((a,i)=>({a,b:a+((i*7)%5)-2}));
 throw Error("Unknown technical fixture");
}
export function drawSpecial(ctx,m,w,h,s={}){
 const {type,rows:r}=m,accent=s.color||"#39b7bd",fg=s.theme==="light"?"#26354a":"#d8e6f0",grid=s.theme==="light"?"#ced6df":"#405063",L=76,R=w-24,T=28,B=h-42,W=Math.max(1,R-L),H=Math.max(1,B-T);
 ctx.clearRect(0,0,w,h);ctx.font=(s.fontSize||13)+"px sans-serif";ctx.textBaseline="middle";ctx.lineWidth=1;
 const line=(x,y,u,v,c=grid,width=1)=>{ctx.strokeStyle=c;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();ctx.lineWidth=1};
 const txt=(a,x,y,c=fg)=>{ctx.fillStyle=c;ctx.fillText(String(a),x,y)};
 const rect=(x,y,a,b,c=accent)=>{ctx.fillStyle=c;ctx.fillRect(x,y,a,b)};
 const circle=(x,y,n,c=accent,outline=false)=>{ctx.beginPath();ctx.arc(x,y,Math.max(1,n),0,Math.PI*2);if(outline){ctx.strokeStyle=c;ctx.stroke()}else{ctx.fillStyle=c;ctx.fill()}};
 const poly=(p,c=accent)=>{ctx.beginPath();p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=c;ctx.fill();ctx.strokeStyle=grid;ctx.stroke()};
 const scales=(x,y)=>{const [a,b]=extent(x),[c,d]=extent(y);return [v=>L+(v-a)/(b-a)*W,v=>B-(v-c)/(d-c)*H,a,b,c,d]};
 const axis=(x,y)=>{if(s.showAxes!==false){line(L,T,L,B);line(L,B,R,B);txt(s.xLabel||x,L,B+20);txt(s.yLabel||y,L,12)}};
 const seriesGrid=(bounds,Y)=>{if(s.showGrid!==false)for(let i=0;i<=4;i++){let v=bounds[0]+i*(bounds[1]-bounds[0])/4;line(L,Y(v),R,Y(v));txt(Number(v.toFixed(2)),5,Y(v))}};
 const alpha=t=>accent+Math.round(45+210*Math.max(0,Math.min(1,t))).toString(16).padStart(2,"0");
 const val=(v,x,y)=>{if(s.showValues)txt(Number(v.toFixed(2)),x,y)};
 if(type==="funnel"){const max=Math.max(1,...r.map(a=>a.value)),dy=H/r.length;r.forEach((a,i)=>{const u=a.value/max*W*.8,v=(r[i+1]?.value??a.value)/max*W*.8,c=L+W/2,y=T+i*dy;poly([[c-u/2,y],[c+u/2,y],[c+v/2,y+dy-Math.min(3,dy/3)],[c-v/2,y+dy-Math.min(3,dy/3)]],alpha(1-i/r.length*.6));txt(a.stage,5,y+dy/2);val(a.value,c-12,y+dy/2)});return}
 if(type==="sankey"){const src=[...new Set(r.map(a=>a.source))],dst=[...new Set(r.map(a=>a.target))],total=r.reduce((n,a)=>n+a.weight,0),gap=Math.min(12,H/(2*Math.max(src.length,dst.length))),unit=(H-gap*Math.max(src.length,dst.length))/total;const nodes=(keys,k)=>{let y=T;return new Map(keys.map(key=>{const height=r.filter(a=>a[k]===key).reduce((n,a)=>n+a.weight,0)*unit;const o={y,offset:0,height};y+=height+gap;return [key,o]}))};const A=nodes(src,"source"),D=nodes(dst,"target");for(const a of r){const u=A.get(a.source),v=D.get(a.target),n=a.weight*unit,y=u.y+u.offset+n/2,z=v.y+v.offset+n/2;ctx.beginPath();ctx.moveTo(L+12,y);ctx.bezierCurveTo(L+W*.45,y,L+W*.55,z,R-12,z);ctx.strokeStyle=alpha(.5);ctx.lineWidth=n;ctx.stroke();ctx.lineWidth=1;u.offset+=n;v.offset+=n;val(a.weight,(L+R)/2,(y+z)/2)}for(const [k,o] of A){rect(L,o.y,12,o.height);txt(k,8,o.y+o.height/2)}for(const [k,o] of D){rect(R-12,o.y,12,o.height);txt(k,R-35,o.y+o.height/2)}return}
 if(["candlestick","ohlc"].includes(type)){const [X,Y,,,lo,hi]=scales(r.map(a=>a.time),r.flatMap(a=>[a.low,a.high]));seriesGrid([lo,hi],Y);axis("Time","Value");const bw=Math.max(2,Math.min(12,W/r.length/2));for(const a of r){const x=X(a.time),c=a.close>=a.open?accent:"#e27777";line(x,Y(a.low),x,Y(a.high),c);if(type==="candlestick")rect(x-bw/2,Math.min(Y(a.open),Y(a.close)),bw,Math.max(1,Math.abs(Y(a.open)-Y(a.close))),c);else{line(x-bw,Y(a.open),x,Y(a.open),c,2);line(x,Y(a.close),x+bw,Y(a.close),c,2)}val(a.close,x+3,Y(a.close)-7)}return}
 if(["gantt","project"].includes(type)){const [X]=scales(r.flatMap(a=>[a.start,a.end]),[0,1]),dy=H/r.length;axis("Time","");for(const [i,a] of r.entries()){const y=T+i*dy;txt(a.entity,5,y+dy/2);rect(X(a.start),y+dy*.22,X(a.end)-X(a.start),dy*.55,alpha(.45));if(type==="project")rect(X(a.start),y+dy*.22,(X(a.end)-X(a.start))*a.progress,dy*.55);val(a.end-a.start,X(a.start)+3,y+dy/2)}return}
 if(type==="forest"){const [X,,lo,hi]=scales(r.flatMap(a=>[a.lower,a.upper,0]),[0,1]);axis("Estimate","");line(X(0),T,X(0),B);if(s.showAxes!==false)for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;txt(Number(v.toFixed(2)),X(v),B+10)}r.forEach((a,i)=>{const y=T+(i+.5)*H/r.length;txt(a.label,5,y);line(X(a.lower),y,X(a.upper),y,accent,2);line(X(a.lower),y-4,X(a.lower),y+4,accent);line(X(a.upper),y-4,X(a.upper),y+4,accent);rect(X(a.estimate)-4,y-4,8,8);val(a.estimate,X(a.estimate)+8,y)});return}
 if(type==="cohort"){const groups=[...new Set(r.map(a=>a.group))],ages=[...new Set(r.map(a=>a.age))].sort((a,b)=>a-b),dx=W/ages.length,dy=H/groups.length;groups.forEach((g,i)=>txt(g,5,T+(i+.5)*dy));ages.forEach((a,i)=>txt(a,L+(i+.5)*dx,T-10));for(const a of r){const x=L+ages.indexOf(a.age)*dx,y=T+groups.indexOf(a.group)*dy;rect(x,y,dx-2,dy-2,alpha(a.retained/a.size));val(a.retained/a.size*100,x+5,y+dy/2)}return}
 if(["kagi","pointfigure"].includes(type)){
  const c=m.columns;if(!c.length){txt("No box movement",L,T);return}
  const [X,Y,,,lo,hi]=scales(c.map((_,i)=>i),c.flatMap(a=>[a.from,a.to]));seriesGrid([lo,hi],Y);axis(type==="pointfigure"?"Box columns":"Reversal","Value");
  c.forEach((a,i)=>{const x=X(i),color=a.direction<0?"#e27777":accent;
   if(type==="kagi"){for(const seg of a.segments)line(x,Y(seg.from),x,Y(seg.to),seg.thick?accent:"#e27777",seg.thick?4:2);if(i)line(X(i-1),Y(a.from),x,Y(a.from),grid)}
   else{const radius=Math.max(1,Math.min(5,W/Math.max(1,c.length*3),H/Math.max(1,(hi-lo)/m.threshold*3)));for(let v=a.firstBox;;v+=a.direction){const y=Y(v*m.threshold);if(a.direction>0){line(x-radius,y-radius,x+radius,y+radius,color,1.5);line(x-radius,y+radius,x+radius,y-radius,color,1.5)}else circle(x,y,radius,color,true);if(v===a.lastBox)break}}
   val(a.to,x+4,Y(a.to))
  });return
 }

 if(["bar3d","scatter3d","surface3d"].includes(type)){
  const az=(s.rotation??35)*Math.PI/180,el=(s.elevation??28)*Math.PI/180,[xa,xb]=extent(r.map(a=>a.x)),[ya,yb]=extent(r.map(a=>a.y)),[za,zb]=extent(r.map(a=>a.z).concat(0));
  const norm=(x,y,z)=>[(x-xa)/(xb-xa)-.5,(y-ya)/(yb-ya)-.5,(z-za)/(zb-za)-.5];
  const project=(x,y,z)=>{const [u,v,k]=norm(x,y,z),q=u*Math.cos(az)-v*Math.sin(az),d=u*Math.sin(az)+v*Math.cos(az),depth=d*Math.cos(el)+k*Math.sin(el),perspective=s.perspective??0,scale=1/(1+perspective*(depth+1.5)/3);return {point:[L+W/2+q*W*.65*scale,T+H/2+(d*Math.sin(el)-k*Math.cos(el)*(s.verticalScale??1))*H*.8*scale],depth}};
  const P=(x,y,z)=>project(x,y,z).point;
  const segment=(a,b,c=grid,width=1)=>line(...a,...b,c,width);
  if(s.showGrid!==false)for(let i=0;i<=4;i++){const x=xa+(xb-xa)*i/4,y=ya+(yb-ya)*i/4;segment(P(x,ya,za),P(x,yb,za));segment(P(xa,y,za),P(xb,y,za))}
  if(s.showAxes!==false){const o=P(xa,ya,za);for(const [p,label] of [[P(xb,ya,za),s.xLabel||"X"],[P(xa,yb,za),s.yLabel||"Y"],[P(xa,ya,zb),"Z"]]){segment(o,p,fg,1.5);txt(label,p[0]+3,p[1])}}
  if(type==="surface3d"){
   const xs=[...new Set(r.map(a=>a.x))].sort((a,b)=>a-b),ys=[...new Set(r.map(a=>a.y))].sort((a,b)=>a-b),map=new Map(r.map(a=>[a.x+","+a.y,a.z])),faces=[];
   for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
    const pts=[[xs[i],ys[j]],[xs[i+1],ys[j]],[xs[i+1],ys[j+1]],[xs[i],ys[j+1]]].map(([x,y])=>[x,y,map.get(x+","+y)]);
    const pp=pts.map(p=>project(...p));faces.push({points:pp.map(p=>p.point),depth:mean(pp.map(p=>p.depth)),z:mean(pts.map(p=>p[2]))});
   }
   for(const face of faces.sort((a,b)=>a.depth-b.depth))poly(face.points,alpha((face.z-za)/(zb-za)));
   if(s.showValues)for(const a of r){const [x,y]=P(a.x,a.y,a.z);val(a.z,x+4,y)}
  }else {
   const sorted=[...r].sort((a,b)=>project(a.x,a.y,a.z).depth-project(b.x,b.y,b.z).depth);
   for(const a of sorted){const [x,y]=P(a.x,a.y,a.z);if(type==="bar3d"){
    const dx=(xb-xa)*.045,dy=(yb-ya)*.045,top=[[a.x-dx,a.y-dy],[a.x+dx,a.y-dy],[a.x+dx,a.y+dy],[a.x-dx,a.y+dy]],bottom=top.map(([x,y])=>P(x,y,0)),upper=top.map(([x,y])=>P(x,y,a.z)),faces=[];
    for(let i=0;i<4;i++){const j=(i+1)%4;faces.push({points:[bottom[i],bottom[j],upper[j],upper[i]],depth:mean([project(...top[i],0).depth,project(...top[j],0).depth,project(...top[i],a.z).depth,project(...top[j],a.z).depth])})}
    for(const f of faces.sort((a,b)=>a.depth-b.depth))poly(f.points,alpha(.55));poly(upper,alpha(.95));
   }else circle(x,y,s.markerSize??5);val(a.z,x+5,y)}
  }return}

 if(["map","cartogram","geoscatter","geolines","geoheat","flowmap","geohex"].includes(type)){const p=r.flatMap(a=>a.polygon??(a.origin?[a.origin,a.destination]:[[a.longitude,a.latitude]])),[X,Y]=scales(p.map(a=>a[0]),p.map(a=>a[1])),max=Math.max(1,...r.map(a=>a.value??a.weight??1));axis("Longitude","Latitude");if(type==="map"||type==="cartogram"){for(const a of r){let pts=a.polygon.map(([x,y])=>[X(x),Y(y)]),x=mean(pts.map(p=>p[0])),y=mean(pts.map(p=>p[1]));if(type==="cartogram"){let radius=Math.sqrt(a.value/max)*Math.min(W,H)*.22;circle(x,y,radius,alpha(.8))}else poly(pts,alpha(a.value/max));txt(a.region,x,y);val(a.value,x,y+14)}}else if(type==="geolines"||type==="flowmap"){for(const a of r){const x=X(a.origin[0]),y=Y(a.origin[1]),u=X(a.destination[0]),v=Y(a.destination[1]),bw=type==="flowmap"?1+6*a.weight/max:1;line(x,y,u,v,accent,bw);const z=Math.atan2(v-y,u-x);poly([[u,v],[u-9*Math.cos(z-.4),v-9*Math.sin(z-.4)],[u-9*Math.cos(z+.4),v-9*Math.sin(z+.4)]],accent);if(type==="flowmap")val(a.weight,(x+u)/2,(y+v)/2)}}else if(type==="geohex"){const bins=new Map(),size=22;for(const a of r){const row=Math.round(Y(a.latitude)/(size*1.5)),col=Math.round((X(a.longitude)-(row%2)*size*.866)/(size*1.732)),k=row+","+col;bins.set(k,(bins.get(k)||0)+a.value)}const peak=Math.max(1,...bins.values());for(const [k,v] of bins){const [row,col]=k.split(",").map(Number),x=col*size*1.732+(row%2)*size*.866,y=row*size*1.5;poly(Array.from({length:6},(_,i)=>[x+size*Math.cos((i+.5)*Math.PI/3),y+size*Math.sin((i+.5)*Math.PI/3)]),alpha(v/peak));val(v,x,y)}}else for(const a of r){const x=X(a.longitude),y=Y(a.latitude);if(type==="geoheat"){for(let i=3;i>=1;i--)circle(x,y,10+i*9,alpha(a.value/max/(i*2)))}else circle(x,y,3+Math.sqrt(a.value/max)*8);val(a.value,x+4,y)}return}
 const points=type==="bland"?m.points:r,[X,Y,,,lo,hi]=scales(points.map(a=>a.x),points.map(a=>a.y).concat(type==="bland"?[m.lower,m.upper]:[]));seriesGrid([lo,hi],Y);axis(type==="bland"?"Pair mean":"X",type==="bland"?"Difference":"Y");
 if(type==="bland")for(const [v,c] of [[m.bias,accent],[m.lower,"#e7ad69"],[m.upper,"#e7ad69"]]){line(L,Y(v),R,Y(v),c);txt(v.toFixed(2),5,Y(v))}
 for(const a of points){const x=X(a.x),y=Y(a.y);circle(x,y,4);if(type==="effect"){circle(x,y,7+a.value/8,accent,true);circle(x,y,12+a.value/8,alpha(.4),true)}val(type==="bland"?a.y:a.value,x+5,y-8)}
}
