// Additional native fixture visualizations. No license capacity, invented geography or OHLC.
import {prepareMulti} from "./multi-charts.mjs";
export const extraTypes=Object.freeze(["radar","parallel-coordinates","streamgraph","range-bars","pyramid-distribution","tornado","ridgeline","sunburst","tree-horizontal","tree-vertical","co-observation","mosaic","heat-contour","gauge-share","solid-share","multi-share","liquid-share","upset","venn-two","error-range","ternary","bubble-frequency","word-cloud","pyramid-frequency","horizon","parallel-sets","alluvial","co-arc","co-chord","co-circular","circle-packing","dendrogram","calendar-graph","onion","circos","hive","force-graph","bullet-share","marimekko"]);
const palette=["#39b7bd","#e6a04c","#8b83e4","#58a778","#dd748c","#4b93df","#b99665","#8b9eaa"];
const sum=a=>a.reduce((x,y)=>x+y,0);
export function prepareExtra(type,rows){
 if(!extraTypes.includes(type))throw Error("Unsupported extra chart");
 let m=prepareMulti("grouped-bar",rows);const pair=["venn-two","tornado","pyramid-distribution"].includes(type),pairLimited=pair&&m.series.length>2;if(pairLimited){const chosen=new Set(m.series.slice(0,2).map(s=>s.name));m=prepareMulti("grouped-bar",rows.filter(r=>chosen.has(r.dimensions.product_id)))}const names=m.series.map(s=>s.name);
 const complete=m.times.map((time,i)=>({time,values:m.series.map(s=>s.points[i].value)})).filter(p=>p.values.every(x=>x!==null));
 const hist=m.series.map(s=>{const counts=new Map();for(const p of s.points)if(p.value!==null)counts.set(p.value,(counts.get(p.value)??0)+1);return {name:s.name,values:[...counts].map(([value,count])=>({value,count})).sort((a,b)=>a.value-b.value),known:sum([...counts.values()]),positive:s.points.filter(p=>p.value!==null&&p.value>0).length}});
 const values=[...new Set(hist.flatMap(h=>h.values.map(x=>x.value)))].sort((a,b)=>a-b);
 if(values.length>24)throw Error("Too many distinct values for this fixture preset");
 const ranges=complete.map(p=>({...p,min:Math.min(...p.values),max:Math.max(...p.values),mean:sum(p.values)/p.values.length}));
 const intersections=new Map();for(const p of complete){const mask=p.values.map(v=>v>0?1:0).join("");intersections.set(mask,(intersections.get(mask)??0)+1)}
 const co=names.map((_,i)=>names.map((_,j)=>complete.filter(p=>p.values[i]>0&&p.values[j]>0).length));
 if(["streamgraph","pyramid-distribution","tornado","upset","venn-two","co-observation","radar","parallel-coordinates","range-bars","error-range","parallel-sets","alluvial","co-arc","co-chord","co-circular"].includes(type)&&rows.length&&names.length<2)throw Error("At least two product series required");
 if(type==="streamgraph"&&rows.some(r=>r.source.channel_id!=="POLL"||r.unit!=="process"))throw Error("Streamgraph requires POLL process observations");
 if(type==="venn-two"&&rows.length&&names.length!==2)throw Error("Venn requires exactly two product series");
 if(["tornado","pyramid-distribution"].includes(type)&&rows.length&&names.length!==2)throw Error("Two product series required");
 if(type==="ternary"&&rows.length&&names.length!==3)throw Error("Ternary requires exactly three products");
 if(type==="radar"&&rows.length&&names.length<3)throw Error("Radar requires three product axes");
 return {type,names,pairLimited,complete,hist,values,ranges,intersections:[...intersections].map(([mask,count])=>({mask,count})).sort((a,b)=>b.count-a.count||a.mask.localeCompare(b.mask)),co,missing:m.unknown,absent:m.absent,known:m.known,provisional:m.provisional,times:m.times,series:m.series};
}
export function drawExtra(ctx,W,H,m,s,{fg,line,unit,tr}){
 const en=tr("date")!=="Дата",L=(ru,enText)=>en?enText:ru,pal=[s.color,...palette.slice(1)],left=56,right=W-20,top=36,bottom=H-35,w=right-left,h=bottom-top,mid=(left+right)/2;
 const text=(v,x,y)=>{ctx.fillStyle=fg;ctx.fillText(String(v),x,y)};
 const rect=(x,y,a,b,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,Math.max(0,a),Math.max(0,b))};
 const path=(pts,color,fill=false)=>{if(!pts.length)return;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));if(fill){ctx.closePath();ctx.fillStyle=color;ctx.fill()}else{ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.stroke()}};
 const circle=(x,y,r,color)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()};
 const max=Math.max(1,...m.values),freq=Math.max(1,...m.hist.flatMap(q=>q.values.map(v=>v.count))),n=m.names.length;
 const legend=()=>{if(s.legend)m.names.slice(0,8).forEach((a,i)=>{const x=left+(i%3)*w/3,y=15+Math.floor(i/3)*12;rect(x,y-8,8,8,pal[i]);text(a,x+11,y)})};
 const axis=()=>{path([[left,top],[left,bottom],[right,bottom]],line)};
 const f=x=>Number(x.toFixed(2)),pct=v=>f(v*100)+"%";
 const xTime=i=>left+w*(i+.5)/Math.max(1,m.complete.length),header=m.type;
 if(!m.known)return L("Нет известных наблюдений","No known observations");
 if(["radar","parallel-coordinates","streamgraph","range-bars","error-range","tornado","upset","venn-two","co-observation","ternary","parallel-sets","alluvial","co-arc","co-chord","co-circular","circos","hive","force-graph","dendrogram"].includes(m.type)&&!m.complete.length)return L("Нет полных совместных измерений","No complete aligned observations");
 let note="";
 switch(m.type){
 case "radar": {
  const R=Math.min(w,h)*.43,cx=mid,cy=top+h/2,ray=(i,v)=>{const a=-Math.PI/2+2*Math.PI*i/n;return [cx+R*v*Math.cos(a),cy+R*v*Math.sin(a)]};
  for(let k=1;k<=4;k++)path([...m.names.map((_,i)=>ray(i,k/4)),ray(0,k/4)],line);
  m.names.forEach((name,i)=>{const p=ray(i,1);path([[cx,cy],p],line);text(name,p[0]-24,p[1]-5)});
  m.complete.slice(-4).forEach((p,i)=>{const pts=p.values.map((v,j)=>ray(j,v/max));path([...pts,pts[0]],pal[i]);text(p.time.slice(5,10),left+i*w/4,H-7)});
  note=L("Оси — продукты, линии — последние совместные замеры","Axes: products; lines: last aligned observations");break}
 case "parallel-coordinates": {
  const px=i=>left+(right-left)*i/Math.max(1,n-1),py=v=>bottom-h*v/max;
  m.names.forEach((name,i)=>{path([[px(i),top],[px(i),bottom]],line);text(name,Math.min(px(i),right-80),bottom+15)});
  m.complete.forEach((p,i)=>path(p.values.map((v,j)=>[px(j),py(v)]),pal[i%pal.length]));note=L("Одна линия = один совместный замер","One line = one aligned observation");break}
 case "streamgraph": {
  const total=Math.max(1,...m.complete.map(p=>sum(p.values))),scale=h/total;
  for(let j=0;j<n;j++){const lo=[],hi=[];for(let i=0;i<m.times.length;i++){
    const p=m.series.map(q=>q.points[i].value);
    if(p.some(v=>v===null)){if(lo.length)path([...hi,...lo.reverse()],pal[j]+"99",true);lo.length=hi.length=0;continue}
    const offset=top+h/2+sum(p)*scale/2-sum(p.slice(0,j))*scale,x=left+w*i/Math.max(1,m.times.length-1);lo.push([x,offset]);hi.push([x,offset-p[j]*scale]);
   }if(lo.length)path([...hi,...lo.reverse()],pal[j]+"99",true)}
  legend();note=L("Центрированный стек POLL: неизвестные интервалы разрывают области","Centered POLL stack: gaps break areas");break}
 case "range-bars":case "error-range":{
  axis();const y=v=>bottom-h*v/max;
  for(const [i,p] of m.ranges.entries()){const x=xTime(i);if(m.type==="range-bars")rect(x-6,y(p.max),12,Math.max(1,y(p.min)-y(p.max)),s.color);else{path([[x-6,y(p.max)],[x+6,y(p.max)],[x,y(p.max)],[x,y(p.min)],[x-6,y(p.min)],[x+6,y(p.min)]],s.color);circle(x,y(p.mean),4,s.color)}text(p.time.slice(5,10),x-14,bottom+16)}
  note=L("Минимум–максимум продуктов в совместный момент; не доверительный интервал","Aligned product min–max; not a confidence interval");break}
 case "pyramid-distribution":case "tornado":{
  const rows=m.type==="pyramid-distribution"?m.values.map(value=>({name:value,a:m.hist[0]?.values.find(v=>v.value===value)?.count??0,b:m.hist[1]?.values.find(v=>v.value===value)?.count??0})):m.complete.map(p=>({name:p.time.slice(5,10),a:p.values[0],b:p.values[1]})),mx=Math.max(1,...rows.flatMap(r=>[r.a,r.b])),dy=h/Math.max(1,rows.length);
  path([[mid,top],[mid,bottom]],line);rows.forEach((r,i)=>{const y=top+i*dy;rect(mid-r.a/mx*w*.4,y+2,r.a/mx*w*.4,dy*.7,pal[0]);rect(mid,y+2,r.b/mx*w*.4,dy*.7,pal[1]);text(r.name,3,y+dy*.65)});legend();note=m.type==="pyramid-distribution"?L("Частоты наблюдаемых значений двух продуктов; не демография","Frequency distributions of two products; not demographics"):L("Зеркальное сравнение совместных наблюдений двух продуктов","Mirrored aligned observations for two products");break}
 case "ridgeline":{
  const dy=h/Math.max(1,n);m.hist.forEach((g,i)=>{const y=top+(i+1)*dy;text(g.name,4,y);const pts=m.values.map((v,j)=>[left+w*j/Math.max(1,m.values.length-1),y-(g.values.find(p=>p.value===v)?.count??0)/freq*dy*.9]);path([[left,y],...pts,[right,y]],pal[i]+"77",true);path(pts,pal[i])});text(unit,left,bottom+22);note=L("Распределения частот, не оценка плотности","Frequency ridges, not density estimates");break}
 case "sunburst":{
  const R=Math.min(w,h)*.46,cx=mid,cy=top+h/2,total=sum(m.hist.map(g=>g.known));let angle=-Math.PI/2;
  function wedge(a,b,r0,r1,color){if(!(b>a))return;const pts=[];for(let i=0;i<=32;i++){let q=a+(b-a)*i/32;pts.push([cx+r1*Math.cos(q),cy+r1*Math.sin(q)])}for(let i=32;i>=0;i--){let q=a+(b-a)*i/32;pts.push([cx+r0*Math.cos(q),cy+r0*Math.sin(q)])}path(pts,color,true)}
  m.hist.forEach((g,i)=>{const end=angle+2*Math.PI*g.known/total;wedge(angle,end,R*.18,R*.55,pal[i]);let sub=angle;g.values.forEach((v,j)=>{const e=sub+2*Math.PI*v.count/total;wedge(sub,e,R*.58,R,pal[i]+(j%2?"99":"dd"));sub=e});angle=end});legend();note=L("Первое кольцо — продукт, второе — частота значения (не часы)","Inner: product; outer: sample value frequency (not hours)");break}
 case "tree-horizontal":case "tree-vertical":{
  const vertical=m.type==="tree-vertical",root=vertical?[mid,top]:[left,top+h/2],leaves=m.hist.flatMap((g,i)=>g.values.map(v=>({...v,name:g.name,group:i}))),span=vertical?w:h,step=span/Math.max(1,leaves.length),pos=(i,level)=>vertical?[left+(i+.5)*step,top+level*h/2]:[left+level*w/2,top+(i+.5)*step];let i=0;
  for(const [j,g] of m.hist.entries()){if(!g.values.length)continue;const p=pos(i+(g.values.length-1)/2,1);path([root,p],line);circle(...p,5,pal[j]);text(g.name,p[0]+4,p[1]-5);for(const v of g.values){const end=pos(i++,2);path([p,end],pal[j]);circle(...end,3,pal[j]);text(v.value+":"+v.count,end[0]+(vertical?-10:-34),end[1]-5)}}circle(...root,7,s.color);note=L("Дерево категорий: продукт → значение и число наблюдений; не кластеризация","Category tree: product → value and frequency; not clustering");break}
 case "co-observation":case "heat-contour":{
  const matrix=m.type==="co-observation"?m.co:m.series.map(q=>q.points.map(p=>p.value)),cols=matrix[0]?.length??0,dx=w/Math.max(1,cols),dy=h/Math.max(1,matrix.length),mx=m.type==="co-observation"?Math.max(1,m.complete.length):max;
  matrix.forEach((r,i)=>{text(m.names[i],3,top+(i+.6)*dy);r.forEach((v,j)=>{const x=left+j*dx,y=top+i*dy;if(v!==null)rect(x,y,dx-1,dy-1,s.color+Math.round(30+225*v/mx).toString(16).padStart(2,"0"));text(v??"—",x+3,y+dy/2)})});note=m.type==="co-observation"?L("Число совместных положительных измерений (не связи ПК)","Co-positive aligned sample counts (not computer connections)"):L("Дискретная тепловая аппроксимация; без интерполяции","Discrete heat approximation; no interpolation");break}
 case "mosaic":{
  const total=sum(m.hist.map(g=>g.known));let x=left;for(const [i,g] of m.hist.entries()){if(!g.known)continue;const dx=w*g.known/total;let y=top;for(const v of g.values){const dh=h*v.count/g.known;rect(x,y,dx-2,dh-2,pal[i]+(v.value%2?"99":"dd"));if(dh>15&&dx>30)text(v.value+":"+v.count,x+3,y+12);y+=dh}x+=dx}legend();note=L("Площадь = частота категории продукт × наблюдаемое значение","Area = product × observed value frequency");break}
 case "gauge-share":case "solid-share":case "multi-share":case "liquid-share":{
  const vals=m.hist.filter(g=>g.known).map(g=>({name:g.name,p:g.positive/g.known})),totalKnown=sum(m.hist.map(g=>g.known)),p=sum(m.hist.map(g=>g.positive))/totalKnown,cx=mid,cy=top+h*.55,R=Math.min(w,h)*.37;
  if(m.type==="liquid-share"){ctx.strokeStyle=line;ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.stroke();ctx.save();ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.clip();rect(cx-R,cy+R-2*R*p,2*R,2*R*p,s.color);ctx.restore();text(pct(p),cx-20,cy)}
  else if(m.type==="multi-share"){ctx.beginPath();ctx.arc(cx,cy,R,Math.PI,2*Math.PI);ctx.strokeStyle=line;ctx.lineWidth=8;ctx.stroke();vals.forEach((v,i)=>{const a=Math.PI*(1+v.p),rr=R*(.96-i*.035);path([[cx,cy],[cx+rr*Math.cos(a),cy+rr*Math.sin(a)]],pal[i]);circle(cx+rr*Math.cos(a),cy+rr*Math.sin(a),3,pal[i])});circle(cx,cy,5,fg);text("0%",cx-R,cy+15);text("100%",cx+R-25,cy+15);legend()}
  else{ctx.beginPath();ctx.arc(cx,cy,R,Math.PI,2*Math.PI);ctx.strokeStyle=line;ctx.lineWidth=12;ctx.stroke();if(m.type==="solid-share"){ctx.beginPath();ctx.arc(cx,cy,R,Math.PI,Math.PI*(1+p));ctx.strokeStyle=s.color;ctx.lineWidth=12;ctx.stroke()}else{const a=Math.PI*(1+p);path([[cx,cy],[cx+R*Math.cos(a),cy+R*Math.sin(a)]],s.color);circle(cx,cy,5,s.color)}text("0%",cx-R,cy+15);text("100%",cx+R-25,cy+15);text(pct(p),cx-18,cy+26)}
  note=L("Доля положительных из известных наблюдений; НЕ утилизация лицензий","Positive share of known observations; NOT license utilization");break}
 case "upset":{
  const maxC=Math.max(1,...m.intersections.map(v=>v.count)),cw=w/Math.max(1,m.intersections.length),base=top+h*.55;for(const [j,v] of m.intersections.entries()){const x=left+(j+.5)*cw;rect(x-cw*.3,base-h*.45*v.count/maxC,cw*.6,h*.45*v.count/maxC,s.color);text(v.count,x-4,base-h*.45*v.count/maxC-3);v.mask.split("").forEach((b,i)=>circle(x,base+15+i*14,4,b==="1"?s.color:line))}m.names.forEach((a,i)=>text(a,3,base+18+i*14));note=L("Точные пересечения положительных замеров; только полные моменты","Exact positive intersections; complete aligned times only");break}
 case "venn-two":{
  const R=Math.min(w,h)*.28,cx=mid,cy=top+h/2;circle(cx-R*.6,cy,R,pal[0]+"88");circle(cx+R*.6,cy,R,pal[1]+"88");const count=k=>m.intersections.find(v=>v.mask===k)?.count??0;text(count("10"),cx-R,cy);text(count("11"),cx-4,cy);text(count("01"),cx+R-6,cy);text(L("Ни одной: ","Neither: ")+count("00"),left,bottom);legend();note=L("Схема Венна (площади не пропорциональны); числа — совместные моменты","Schematic Venn (areas not proportional); counts are aligned times");break}
 case "ternary":{
  const A=[mid,top],B=[left,bottom],C=[right,bottom];path([A,B,C,A],line);[A,B,C].forEach((p,i)=>text(m.names[i],Math.min(p[0]+3,right-90),p[1]+(i===0?-5:16)));
  let zeros=0;for(const p of m.complete){const total=sum(p.values);if(total===0){zeros++;continue}const f=p.values.map(v=>v/total);circle(f[0]*A[0]+f[1]*B[0]+f[2]*C[0],f[0]*A[1]+f[1]*B[1]+f[2]*C[1],4,s.color)}note=L("Три доли одного совместного замера; исключено нулевых сумм: ","Three shares of one aligned observation; zero totals omitted: ")+zeros;break}
 case "bubble-frequency":{
  axis();const maxCount=Math.max(1,...m.hist.flatMap(g=>g.values.map(v=>v.count)));for(const [i,g] of m.series.entries())for(const [j,p] of g.points.entries()){if(p.value===null)continue;const count=m.hist[i].values.find(v=>v.value===p.value).count,x=left+w*(j+.5)/m.times.length,y=bottom-h*p.value/max;circle(x,y,Math.sqrt(count/maxCount)*11,pal[i]+"aa")}legend();note=L("X — время, Y — значение, площадь пузыря — частота значения по продукту","X time, Y value, bubble area = product value frequency");break}
 case "word-cloud":{
  const arr=m.hist.filter(g=>g.known).sort((a,b)=>b.known-a.known),peak=Math.max(...arr.map(g=>g.known));
  const dy=h/Math.max(1,arr.length);arr.forEach((g,i)=>{const font=Math.min(32,Math.max(11,Math.floor(dy*.72)),Math.floor(w/Math.max(1,g.name.length)*1.5)),px=Math.max(8,Math.round(font*(.55+.45*g.known/peak)));ctx.font=px+"px system-ui";ctx.fillStyle=pal[m.names.indexOf(g.name)];ctx.fillText(g.name,left+(w-px*g.name.length*.55)/2,top+(i+.7)*dy);text(g.known,right-25,top+(i+.7)*dy)});ctx.font=s.fontSize+"px system-ui";note=L("Размер текста соответствует частоте известных наблюдений, с ограничением длины","Word size encodes known sample frequency, fitted to available width");break}
 case "pyramid-frequency":{
  const arr=m.hist.filter(g=>g.known).sort((a,b)=>a.known-b.known),total=sum(arr.map(g=>g.known));let cumulative=0;
  for(const g of arr){const low=Math.sqrt(cumulative/total),high=Math.sqrt((cumulative+=g.known)/total),i=m.names.indexOf(g.name),a=w*.46;path([[mid-a*low,top+h*low],[mid+a*low,top+h*low],[mid+a*high,top+h*high],[mid-a*high,top+h*high]],pal[i],true);text(g.name+" · "+g.known,mid-40,top+h*(low+high)/2)}note=L("Площадь слоя пирамиды = число известных наблюдений","Pyramid layer area = known sample count");break}
 case "horizon":{
  const bands=3,bandMax=max/bands,dy=h/Math.max(1,n),dx=w/Math.max(1,m.times.length);
  for(const [i,g] of m.series.entries()){const y=top+i*dy;text(g.name,3,y+dy*.6);for(const [j,p] of g.points.entries())if(p.value!==null)for(let b=0;b<bands;b++){const fraction=Math.max(0,Math.min(1,(p.value-b*bandMax)/bandMax));if(fraction)rect(left+j*dx,y+dy-dy*fraction,Math.max(1,dx-1),dy*fraction,s.color+["55","99","ee"][b])}}note=L("Сложенные положительные диапазоны, дискретная горизонтная аппроксимация; пропуски пусты","Folded positive bands, discrete horizon approximation; missing values blank");break}
 case "parallel-sets":case "alluvial":{
  const count=m.complete.length,dx=w/Math.max(1,n-1),bar=12,gap=14,usable=h-gap,groups=m.names.map((_,i)=>[m.complete.filter(p=>p.values[i]===0).length,m.complete.filter(p=>p.values[i]>0).length]),starts=groups.map(g=>[top,top+usable*g[0]/count+gap]),offsets=starts.map(a=>[...a]);
  for(const p of m.intersections){
   const pts=p.mask.split("").map((v,i)=>{const state=Number(v),y=offsets[i][state];offsets[i][state]+=usable*p.count/count;return {x:left+i*dx,y,dy:usable*p.count/count}});
   for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],x1=a.x+bar/2,x2=b.x-bar/2,points=[];for(let k=0;k<=12;k++){const t=k/12,u=m.type==="alluvial"?t*t*(3-2*t):t;points.push([x1+(x2-x1)*t,a.y+(b.y-a.y)*u])}for(let k=12;k>=0;k--){const t=k/12,u=m.type==="alluvial"?t*t*(3-2*t):t;points.push([x1+(x2-x1)*t,a.y+(b.y-a.y)*u+a.dy])}path(points,pal[p.mask.split("").filter(x=>x==="1").length%pal.length]+"88",true)}
  }groups.forEach((g,i)=>{g.forEach((v,j)=>rect(left+i*dx-bar/2,starts[i][j],bar,usable*v/count,j?s.color:"#8395a8"));text(m.names[i],Math.min(left+i*dx-10,right-80),bottom+16)});note=L("Потоки — распределение 0/положительно по продуктам в одних моментах, не переходы пользователей","Bands encode zero/positive states in aligned times, not user transitions");break}
 case "co-arc":case "co-chord":case "co-circular":{
  const R=Math.min(w,h)*.38,cy=top+h/2,coords=m.names.map((_,i)=>m.type==="co-arc"?[left+w*i/Math.max(1,n-1),bottom-15]:[mid+R*Math.cos(-Math.PI/2+i*2*Math.PI/n),cy+R*Math.sin(-Math.PI/2+i*2*Math.PI/n)]);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const value=m.co[i][j];if(!value)continue;const a=coords[i],b=coords[j];ctx.strokeStyle=pal[i]+"99";ctx.lineWidth=1+6*value/Math.max(1,m.complete.length);ctx.beginPath();ctx.moveTo(...a);if(m.type==="co-arc")ctx.quadraticCurveTo((a[0]+b[0])/2,bottom-15-Math.abs(a[0]-b[0])*.45,...b);else if(m.type==="co-chord")ctx.quadraticCurveTo(mid,cy,...b);else ctx.lineTo(...b);ctx.stroke()}
  coords.forEach((p,i)=>{circle(...p,6,pal[i]);text(m.names[i],Math.min(p[0]-12,right-80),p[1]+15)});note=L("Рёбра = совместные положительные наблюдения, не сетевые/лицензионные связи","Edges are co-positive aligned observations, not network or license connections");break}
 case "circle-packing":{
  // Equal scale, bounded shelf packing: radii encode observed frequency exactly, placement approximate.
  const groups=m.hist.flatMap((g,i)=>g.values.map(v=>({...v,name:g.name,i}))).sort((a,b)=>b.count-a.count),base=Math.max(1,...groups.map(v=>v.count));
  let scale=Math.min(w,h)*.19,fit=null;for(let trial=0;trial<60;trial++){let x=left,y=top,row=0;const placed=[];let valid=true;for(const g of groups){const r=Math.sqrt(g.count/base)*scale;if(x+2*r>right){x=left;y+=row+3;row=0}if(y+2*r>bottom){valid=false;break}placed.push({...g,r,x:x+r,y:y+r});x+=2*r+3;row=Math.max(row,2*r)}if(valid){fit=placed;break}scale*=.9}
  if(!fit)throw Error("Circle packing layout too dense");for(const p of fit){circle(p.x,p.y,p.r,pal[p.i]+"bb");if(p.r>=12)text(p.value+":"+p.count,p.x-11,p.y+4)}legend();note=L("Приближённая укладка без наложений; площадь круга = частота","Approximate non-overlapping packing; circle area = frequency");break}
 case "dendrogram":{
  if(m.complete.length<2||n<2)return L("Нужно минимум два полных замера и два продукта","Need at least two complete observations and products");
  const dist=(i,j)=>Math.sqrt(sum(m.complete.map(p=>(p.values[i]-p.values[j])**2))/m.complete.length);
  let clusters=m.names.map((name,i)=>({name,ids:[i],height:0}));while(clusters.length>1){let best=[Infinity,0,1];for(let i=0;i<clusters.length;i++)for(let j=i+1;j<clusters.length;j++){const a=clusters[i],b=clusters[j],d=sum(a.ids.flatMap(x=>b.ids.map(y=>dist(x,y))))/(a.ids.length*b.ids.length);if(d<best[0])best=[d,i,j]}const [height,i,j]=best,a=clusters[i],b=clusters[j];clusters=clusters.filter((_,k)=>k!==i&&k!==j);clusters.push({ids:[...a.ids,...b.ids],height,children:[a,b]})}
  const root=clusters[0],peak=Math.max(1e-9,root.height),dx=w*.78,dy=h/n;let leaf=0;
  const branch=c=>{const x=left+dx*(1-c.height/peak);if(!c.children){const y=top+(leaf+++.5)*dy;text(c.name,x+4,y+4);return [x,y]}const values=c.children.map(branch),y=(values[0][1]+values[1][1])/2;for(const [xx,yy] of values)path([[xx,yy],[x,yy],[x,y]],s.color);return [x,y]};branch(root);text(L("Расстояние: ","Distance: ")+f(root.height),left,H-8);note=L("Иерархическая кластеризация average linkage, RMS-разность парных значений","Average-linkage clustering, RMS paired-value distance");break}
 case "calendar-graph":{
  const cells=new Map();m.times.forEach((t,j)=>{const date=t.slice(0,10);if(!cells.has(date))cells.set(date,[]);for(const q of m.series){const v=q.points[j].value;if(v!==null)cells.get(date).push(v)}});const dates=[...cells.keys()].sort(),first=Date.parse(dates[0]+"T00:00:00Z"),last=Date.parse(dates.at(-1)+"T00:00:00Z"),span=(last-first)/86400000+1;if(span>366)throw Error("Calendar graph range limit");
  const offset=new Date(first).getUTCDay(),cols=Math.ceil((span+offset)/7),dx=w/Math.max(1,cols),dy=h/7,points=new Map(),peak=Math.max(1,...dates.map(d=>cells.get(d).length));
  for(const date of dates){const vals=cells.get(date);if(!vals.length)continue;const i=(Date.parse(date+"T00:00:00Z")-first)/86400000+offset,x=left+(Math.floor(i/7)+.5)*dx,y=top+(i%7+.5)*dy;points.set(date,[x,y]);const prev=new Date(Date.parse(date+"T00:00:00Z")-86400000).toISOString().slice(0,10);if(points.has(prev))path([points.get(prev),[x,y]],line);circle(x,y,Math.max(2,Math.min(dx,dy)*.33*Math.sqrt(vals.length/peak)),s.color);if(dx>=25)text(date.slice(8),x-6,y+4)}note=L("Узлы — дни с известными наблюдениями; связи только между соседними днями","Nodes: days with known samples; edges only between adjacent days");break}
 case "onion":{
  const total=sum(m.hist.map(g=>g.known)),R=Math.min(w,h)*.43,cx=mid,cy=top+h/2,arr=m.hist.filter(g=>g.known).sort((a,b)=>a.known-b.known),bounds=[];let c=0;for(const g of arr)bounds.push({g,r:R*Math.sqrt((c+=g.known)/total)});for(const b of bounds.reverse()){circle(cx,cy,b.r,pal[m.names.indexOf(b.g.name)]);if(b.r>20)text(b.g.known,cx-b.r+5,cy)}legend();note=L("Площадь каждого концентрического слоя = известные наблюдения продукта","Area of each concentric layer = product known observations");break}
 case "circos":{
  const R=Math.min(w,h)*.38,cx=mid,cy=top+h/2,point=(i,r)=>[cx+r*Math.cos(-Math.PI/2+i*2*Math.PI/n),cy+r*Math.sin(-Math.PI/2+i*2*Math.PI/n)],maxKnown=Math.max(1,...m.hist.map(g=>g.known));
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(m.co[i][j]){ctx.beginPath();ctx.moveTo(...point(i,R*.7));ctx.quadraticCurveTo(cx,cy,...point(j,R*.7));ctx.strokeStyle=pal[i]+"99";ctx.lineWidth=1+5*m.co[i][j]/Math.max(1,m.complete.length);ctx.stroke()}
  for(let i=0;i<n;i++){const a=-Math.PI/2+i*2*Math.PI/n;ctx.beginPath();ctx.arc(cx,cy,R,a-.7*Math.PI/n,a+.7*Math.PI/n);ctx.strokeStyle=pal[i];ctx.lineWidth=4+12*m.hist[i].known/maxKnown;ctx.stroke();const p=point(i,R+16);text(m.names[i],Math.min(p[0]-14,right-80),p[1])}
  note=L("Внешняя дорожка — известные записи; хорды — совместные положительные замеры","Outer track: known records; chords: co-positive aligned samples");break}
 case "hive":{
  const R=Math.min(w,h)*.44,cx=mid,cy=top+h/2,p=(i,j)=>{const a=-Math.PI/2+i*2*Math.PI/n,r=R*(.25+.75*(j+.5)/Math.max(1,m.complete.length));return [cx+r*Math.cos(a),cy+r*Math.sin(a)]};
  for(let i=0;i<n;i++){const a=-Math.PI/2+i*2*Math.PI/n;path([[cx,cy],[cx+R*Math.cos(a),cy+R*Math.sin(a)]],line);text(m.names[i],Math.min(cx+R*Math.cos(a),right-70),cy+R*Math.sin(a))}
  for(const [j,g] of m.complete.entries()){for(let i=0;i<n;i++)if(g.values[i]>0){for(let k=i+1;k<n;k++)if(g.values[k]>0)path([p(i,j),p(k,j)],pal[i]+"88");circle(...p(i,j),3,pal[i])}}note=L("Оси — продукты; расстояние — порядок замера; связи — совпадение положительных наблюдений","Axes: products; radius: sample order; links: co-positive observations");break}
 case "force-graph":{
  const R=Math.min(w,h)*.3,cx=mid,cy=top+h/2,pts=m.names.map((_,i)=>[cx+R*Math.cos(2*Math.PI*i/n),cy+R*Math.sin(2*Math.PI*i/n)]);
  // Deterministic bounded force layout, weighted by observed co-occurrence only.
  for(let step=0;step<60;step++){const force=pts.map(()=>[0,0]);for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const dx=pts[j][0]-pts[i][0],dy=pts[j][1]-pts[i][1],d=Math.max(1,Math.hypot(dx,dy)),v=-400/d**2+(m.co[i][j]?(.012*m.co[i][j])*(d-R*.8):0);force[i][0]+=dx/d*v;force[i][1]+=dy/d*v;force[j][0]-=dx/d*v;force[j][1]-=dy/d*v}for(let i=0;i<n;i++){pts[i][0]=Math.max(left+8,Math.min(right-8,pts[i][0]+force[i][0]));pts[i][1]=Math.max(top+8,Math.min(bottom-8,pts[i][1]+force[i][1]))}}
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(m.co[i][j])path([pts[i],pts[j]],pal[i]+"88");pts.forEach((p,i)=>{circle(...p,7,pal[i]);text(m.names[i],Math.min(p[0]+5,right-70),p[1]-7)});note=L("Граф вычисленных совместных наблюдений, не связи инфраструктуры","Graph of computed co-observations, not infrastructure links");break}
 case "bullet-share":{
  if(!Number.isFinite(s.bulletTarget)||s.bulletTarget<0||s.bulletTarget>100)throw Error("Invalid explicit demonstration target");
  const vals=m.hist.filter(g=>g.known),dy=h/Math.max(1,vals.length),x=left+w*s.bulletTarget/100;
  vals.forEach((g,i)=>{const y=top+i*dy,share=g.positive/g.known;text(g.name,4,y+dy*.55);rect(left,y+dy*.25,w,dy*.4,line);rect(left,y+dy*.32,w*share,dy*.26,pal[i]);path([[x,y+dy*.17],[x,y+dy*.72]],fg);text(pct(share),Math.min(right-40,left+w*share+4),y+dy*.55)});text("0%",left,bottom+17);text("100%",right-25,bottom+17);note=L("Цель задаётся пользователем для доли положительных из известных; не норматив лицензий. Цель: ","User-defined target for positive share of known samples; not license threshold. Target: ")+s.bulletTarget+"%";break}
 case "marimekko":{
  const total=sum(m.hist.map(g=>g.known));let x=left;for(const [i,g] of m.hist.entries()){if(!g.known)continue;let y=bottom;const dx=w*g.known/total;for(const v of g.values){const dh=h*v.count/g.known;y-=dh;rect(x,y,dx-1,dh-1,pal[m.values.indexOf(v.value)%pal.length]);if(dx>25&&dh>14)text(v.value+" · "+pct(v.count/g.known),x+2,y+12)}text(g.name,Math.min(x,right-70),bottom+14);text(pct(g.known/total),x,bottom+28);x+=dx}note=L("Ширина продукта = доля известных записей, высота = частота значения внутри продукта","Product width = known record share; height = value frequency within product");break}
 default:throw Error("Missing renderer "+header);
 }
 return note+(m.pairLimited?" · "+L("Первые два продукта по имени: ","First two products by name: ")+m.names.join(", "):"")+" · "+L("известно","known")+": "+m.known+" · "+L("пропуски","missing")+": "+(m.missing+m.absent)+" · "+L("предварительные","provisional")+": "+m.provisional;
}
