// Deterministic, local synthetic C-05 observations. No real computer, person or license system.
import {channels,parseFixtures,filterRows} from "./model.mjs";
const DAY=86400000,iso=t=>new Date(t).toISOString(),day=t=>iso(t).slice(0,10);
export const demoProducts=Object.freeze(["AutoCAD","Revit","Civil 3D","Inventor","SolidWorks","NX","CATIA","КОМПАС-3D","AVEVA E3D","Navisworks","Tekla Structures","ANSYS"]);
export function createReportFixture(){
  const last=Date.UTC(2026,11,26),metrics=[];
  for(let d=0;d<60;d++){
    const t=last-(59-d)*DAY+8*3600000,weekday=new Date(t).getUTCDay(),weekend=weekday===0||weekday===6;
    for(let p=0;p<demoProducts.length;p++)for(let u=0;u<6;u++){
      const person=(p*3+u)%36,device=(person*7+Math.floor(d/10)*5)%48;
      for(const [k,[channel,c]] of Object.entries(channels).entries()){
        const seed=(d*17+p*23+u*11+k*7)%97;
        const unknown=seed%19===0,base=weekend?((seed+p)%5===0?1:0):Math.max(0,Math.round(3+2*Math.sin(d/4+p/2)+p%4+u%3+(seed%7-3)*.7));
        const value=unknown?null:Math.max(0,base+(k===0?0:k===1?1:k===2?(seed%3)-1:seed%2));
        metrics.push({metric_id:c.metric,definition_version:"fixture-v1",dimensions:{product_id:demoProducts[p],user_id:"DEMO-U"+String(person+1).padStart(2,"0"),device_id:"DEMO-PC"+String(device+1).padStart(2,"0")},
          period:{from:iso(t),to:iso(t+300000)},grain:"5m",value,unit:c.unit,quality:unknown?"unknown":d===59?"provisional":"confirmed",coverage:unknown?null:1,
          source:{source_id:c.source,channel_id:channel,source_record_refs:[`fixture-report-${d}-${p}-${u}-${k}`],mapping_version:"fixture-v1",rule_version:"fixture-v1",resolution_reason:"explicit-fixture-channel",revision:1},
          authorization_context:"fixture-only",computed_at:iso(last+9*3600000),day_status:d===59?"provisional":"closed",comparison_compatible:k===1||k===2});
      }
    }
  }
  return parseFixtures({data_mode:"fixture",business_day:day(last),metrics});
}
const dimensions={overview:"product_id",programs:"product_id",users:"user_id",computers:"device_id",analytics:"product_id"};
function acc(){return {count:0,known:0,mean:0,positive:0,unknown:0,provisional:0,peak:null}}
function add(a,r){
  a.count++;if(r.day_status==="provisional")a.provisional++;
  if(r.value===null){a.unknown++;return}
  a.known++;if(r.value>0)a.positive++;a.mean+=(r.value-a.mean)/a.known;a.peak=a.peak===null?r.value:Math.max(a.peak,r.value);
}
function result(a){return {...a,mean:a.known?a.mean:null}}
function get(map,key){if(!map.has(key))map.set(key,acc());return map.get(key)}
export function buildReport(data,filters,view){
  if(data.data_mode!=="fixture"||!Object.hasOwn(dimensions,view))throw Error("Fixture report view required");
  const rows=filterRows(data,filters),dimension=dimensions[view],daily=new Map(),group=new Map(),heat=new Map(),profiles=new Map(),cross=new Map(),crossCounts=new Map(),total=acc();
  const crossDimension=view==="programs"?"user_id":["users","computers"].includes(view)?"product_id":null;
  const unique={products:new Set(),users:new Set(),computers:new Set()};
  let knownClosed=0,knownPrelim=0,unknown=0,values=[],signature=null;
  const identities=new Set();
  for(const r of rows){
    const date=r.period.from.slice(0,10),name=r.dimensions[dimension];
    if(r.source.channel_id!==filters.channel||r.source.source_id!==channels[filters.channel].source||r.metric_id!==channels[filters.channel].metric||r.unit!==channels[filters.channel].unit||r.authorization_context!=="fixture-only")throw Error("Incompatible report observation");
    const semantics=[r.definition_version,r.grain,r.source.mapping_version,r.source.rule_version,Date.parse(r.period.to)-Date.parse(r.period.from)];
    if(!semantics.slice(0,4).every(v=>typeof v==="string"&&v.trim())||!Number.isFinite(semantics[4])||semantics[4]<=0)throw Error("Invalid report semantics");
    const scope=[r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id,r.period.from];
    if(!scope.every(v=>typeof v==="string"&&v.trim()))throw Error("Invalid observation identity");
    const identity=JSON.stringify(scope);
    if(identities.has(identity))throw Error("Duplicate report observation");
    identities.add(identity);
    const next=JSON.stringify(semantics);
    if(signature!==null&&signature!==next)throw Error("Mixed report observation semantics");
    signature=next;
    if(!["closed","corrected","provisional"].includes(r.day_status)||(r.period.from.slice(0,10)===data.business_day&&r.day_status!=="provisional"))throw Error("Unsupported report maturity");
    if(r.value!==null&&(!Number.isFinite(r.value)||r.value<0||!["confirmed","provisional"].includes(r.quality)||!Number.isFinite(r.coverage)||r.coverage<=0||r.coverage>1))throw Error("Invalid known report evidence");
    add(total,r);add(get(daily,date),r);add(get(group,name),r);add(get(heat,JSON.stringify([name,date])),r);
    if(!profiles.has(name))profiles.set(name,{products:new Set(),users:new Set(),computers:new Set(),days:new Set(),positiveDays:new Set()});
    if(crossDimension){const secondary=r.dimensions[crossDimension];add(get(cross,JSON.stringify([name,secondary])),r);crossCounts.set(secondary,(crossCounts.get(secondary)??0)+1)}
    const profile=profiles.get(name);profile.products.add(r.dimensions.product_id);profile.users.add(r.dimensions.user_id);profile.computers.add(r.dimensions.device_id);profile.days.add(date);if(r.value!==null&&r.value>0)profile.positiveDays.add(date);
    unique.products.add(r.dimensions.product_id);unique.users.add(r.dimensions.user_id);unique.computers.add(r.dimensions.device_id);
    if(r.value===null)unknown++;else {values.push(r.value);if(r.day_status==="provisional")knownPrelim++;else knownClosed++}
  }
  const days=[];for(let t=Date.parse(filters.from);t<=Date.parse(filters.to);t+=DAY){if(days.length>=366)throw Error("Report range exceeds 366 days");days.push(day(t))}
  const groups=[...group].map(([name,a])=>({name,...result(a),...Object.fromEntries(Object.entries(profiles.get(name)).map(([k,v])=>[k,v.size]))})).sort((a,b)=>(b.mean??-1)-(a.mean??-1)||a.name.localeCompare(b.name));
  const trend=days.map(date=>({date,...result(daily.get(date)??acc())}));
  const matrix=groups.slice(0,12).map(g=>({name:g.name,cells:days.map(date=>result(heat.get(JSON.stringify([g.name,date]))??acc()))}));
  const crossColumns=[...crossCounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,12).map(([name])=>name);
  const crossMatrix=crossDimension?{dimension:crossDimension,columns:crossColumns,rows:groups.slice(0,12).map(g=>({name:g.name,cells:crossColumns.map(c=>result(cross.get(JSON.stringify([g.name,c]))??acc()))}))}:null;
  return {view,dimension,crossMatrix,unit:channels[filters.channel].unit,rows:rows.length,total:result(total),unique:Object.fromEntries(Object.entries(unique).map(([k,v])=>[k,v.size])),days,trend,groups,matrix,quality:{knownClosed,knownPrelim,unknown},values};
}
export function zoomRange(length,current,anchor,direction){
  if(!Number.isInteger(length)||length<1||!Array.isArray(current)||current.length!==2||!current.every(Number.isInteger)||current[0]<0||current[1]>=length||current[0]>current[1]||!Number.isFinite(anchor)||anchor<0||anchor>1||![1,-1].includes(direction))throw Error("Invalid zoom");
  const width=current[1]-current[0]+1,span=direction===1?Math.max(1,Math.floor(width*.75)):Math.min(length,Math.ceil(width*1.5));
  const center=current[0]+anchor*(width-1),start=Math.max(0,Math.min(length-span,Math.round(center-anchor*(span-1))));
  return [start,start+span-1];
}
export function brushedRange(current,start,end){
  if(!Array.isArray(current)||current.length!==2||!current.every(Number.isInteger)||current[0]<0||current[0]>current[1]||![start,end].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error("Invalid brush");
  const n=current[1]-current[0],a=current[0]+Math.floor(Math.min(start,end)*n),b=current[0]+Math.ceil(Math.max(start,end)*n);
  return [a,b];
}

// Stable cohort selection from the unzoomed report; zoom only slices the selected series.
export function reportTrendSeries(base,range,limit=4){
  if(!base||!Array.isArray(base.days)||!Array.isArray(base.matrix)||!Array.isArray(range)||range.length!==2||
    !range.every(Number.isInteger)||range[0]<0||range[0]>range[1]||range[1]>=base.days.length||!Number.isInteger(limit)||limit<1||limit>8)throw Error("Invalid trend series range");
  return base.matrix.filter(g=>g.cells.some(c=>c.known>0)).slice(0,limit)
    .map(g=>({name:g.name,points:g.cells.slice(range[0],range[1]+1).map((c,i)=>({date:base.days[range[0]+i],...c}))}));
}

// Named calculated measures only: no executable expressions, no inferred utilization.
export function reportMeasure(point,metric){
  if(!point||![point.count,point.known,point.positive].every(v=>Number.isSafeInteger(v)&&v>=0)||
    point.known>point.count||point.positive>point.known||
    (point.known?(!Number.isFinite(point.mean)||point.mean<0):point.mean!==null))throw Error("Invalid report measure evidence");
  if(metric==="mean")return point.mean;
  if(metric==="known-share")return point.count?100*point.known/point.count:null;
  if(metric==="positive-share")return point.known?100*point.positive/point.known:null;
  throw Error("Unknown report measure");
}
export function sampleQuantiles(values){
  if(!Array.isArray(values)||values.length>100000||values.some(v=>!Number.isFinite(v)||v<0))throw Error("Invalid known samples");
  const sorted=[...values].sort((a,b)=>a-b);
  if(!sorted.length)return {p50:null,p95:null};
  // Nearest rank: rank = ceil(p*n), not interpolation and not time weighted.
  return {p50:sorted[Math.ceil(.5*sorted.length)-1],p95:sorted[Math.ceil(.95*sorted.length)-1]};
}


// Distinct report semantics: counts are received identities, never inferred time or capacity.
export function reportPresentation(m,lang="ru"){
  const en=lang==="en",L=(ru,enText)=>en?enText:ru,unique=m.unique;
  const count=(label,value)=>[label,value],active=m.groups.filter(g=>g.positive>0).length;
  const knownPct=m.rows?100*m.total.known/m.rows:null,positivePct=m.total.known?100*m.total.positive/m.total.known:null;
  const quantiles=sampleQuantiles(m.values);
  const common=[count(L("Получено наблюдений","Received observations"),m.rows),count(L("Предварительные","Provisional"),m.total.provisional)];
  const c={products:[L("ПО (разных)","Distinct software"),g=>g.products],users:[L("Пользователи","Users"),g=>g.users],computers:[L("Компьютеры","Computers"),g=>g.computers],days:[L("Дней со снимками","Days with snapshots"),g=>g.days],positiveDays:[L("Дней с >0","Days with >0"),g=>g.positiveDays]};
  const profiles={
    overview:{group:L("Программа","Software"),ranking:L("Рейтинг ПО по среднему","Software ranking by mean"),heat:L("ПО × даты","Software × dates"),table:L("Сводка портфеля ПО","Software portfolio summary"),description:L("Общая картина портфеля ПО и полноты полученных наблюдений.","Portfolio overview and received observation quality."),columns:[c.users,c.computers],kpis:[count(L("Программы","Software"),unique.products),count(L("Пользователи","Users"),unique.users),count(L("Компьютеры","Computers"),unique.computers),count(L("Среднее известных","Mean of known"),m.total.mean)]},
    programs:{group:L("Программа","Software"),ranking:L("Рейтинг программ по среднему","Software ranking by mean"),heat:L("Активность программ по дням","Software activity by day"),table:L("Охват каждой программы","Reach per software"),description:L("Какие программы наблюдались, сколько разных пользователей и компьютеров связано с каждой.","Which software was observed and how many distinct users and computers are associated with each."),columns:[c.users,c.computers,c.days,c.positiveDays],kpis:[count(L("Программы в снимках","Observed software"),unique.products),count(L("ПО с положительными снимками","Software with positive snapshots"),active),count(L("Пользователи ПО","Software users"),unique.users),count(L("Пик снимка","Peak snapshot"),m.total.peak)]},
    users:{group:L("Пользователь","User"),ranking:L("Пользователи по среднему снимка","Users by mean snapshot"),heat:L("Пользователи × дни","Users × days"),table:L("Профиль пользователя: ПО и ПК","User profile: software and PCs"),description:L("Изучение наблюдаемых пользователей и разнообразия используемых программ и устройств. Не оценка продуктивности.","Observed users and diversity of software and devices. Not a productivity assessment."),columns:[c.products,c.computers,c.days,c.positiveDays],kpis:[count(L("Пользователи в снимках","Observed users"),unique.users),count(L("Пользователи с >0","Users with >0"),active),count(L("ПО на пользователя (среднее)","Mean distinct software per user"),m.groups.length?m.groups.reduce((s,g)=>s+g.products,0)/m.groups.length:null),count(L("Доля положительных известных, %","Positive share of known, %"),positivePct)]},
    computers:{group:L("Компьютер","Computer"),ranking:L("Компьютеры по среднему снимка","Computers by mean snapshot"),heat:L("Компьютеры × дни","Computers × days"),table:L("Профиль компьютера: ПО и пользователи","Computer profile: software and users"),description:L("Охват наблюдаемых рабочих станций, их программ и пользователей. Не загрузка CPU или инвентаризация всей сети.","Observed workstations, software and users. Not CPU load or a full network inventory."),columns:[c.products,c.users,c.days,c.positiveDays],kpis:[count(L("Компьютеры в снимках","Observed computers"),unique.computers),count(L("ПК с >0","Computers with >0"),active),count(L("ПО на ПК (среднее)","Mean distinct software per PC"),m.groups.length?m.groups.reduce((s,g)=>s+g.products,0)/m.groups.length:null),count(L("Пользователи ПК","Computer users"),unique.users)]},
    analytics:{group:L("Программа","Software"),ranking:L("Средние по ПО","Mean by software"),heat:L("ПО × дни: качество и значения","Software × days: quality and values"),table:L("Статистика наблюдений по ПО","Observation statistics by software"),description:L("Контроль полноты, неизвестных, предварительности и распределения показателей с раздельной сверкой каналов.","Completeness, unknown and provisional values, distribution and separate source review."),columns:[[L("Известные, %","Known, %"),g=>reportMeasure(g,"known-share")],[L("Положительные, %","Positive, %"),g=>reportMeasure(g,"positive-share")]],kpis:[count(L("Известные / полученные, %","Known / received, %"),knownPct),count(L("Неизвестные","Unknown"),m.total.unknown),count("P50",quantiles.p50),count("P95",quantiles.p95)]}
  };
  const p=profiles[m.view];if(!p)throw Error("Unknown report presentation");return {...p,kpis:[...p.kpis,...common]};
}
