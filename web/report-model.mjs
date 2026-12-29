import {drainSteps,runSteps} from "./cooperative-work.mjs";
import {normalizeFilterPreset} from "./dimension-filters.mjs";
import {createDailySelectionCache} from "./daily-selection-cache.mjs";
// Deterministic, local synthetic C-05 observations. No real computer, person or license system.
import {channels,parseFixtures,filterRows,isIndexedFixtureData} from "./model.mjs";
import {POLL_STEP} from "./poll-usage.mjs";
import {aggregatePollStream} from "./poll-stream-aggregate.mjs";
const DAY=86400000,iso=t=>new Date(t).toISOString(),day=t=>iso(t).slice(0,10);
export const demoProducts=Object.freeze(["AutoCAD","Revit","Civil 3D","Inventor","SolidWorks","NX","CATIA","КОМПАС-3D","AVEVA E3D","Navisworks","Tekla Structures","ANSYS"]);
export function demoDeviceName(n,kind="PC"){const tag=n%5===0?"SPI":n%7===0?(n%2?"SPPID":"SPID"):"CAD";return "DEMO-"+tag+"-"+kind+String(n).padStart(2,"0")}
const executableNames=["acad.exe","revit.exe","civil3d.exe","inventor.exe","sldworks.exe","ugraf.exe","cnext.exe","k3d.exe","e3d.exe","roamer.exe","tekla.exe","ansys.exe"];
// Synthetic rows of the existing agent's five logical fields. No actual database or PC access.
export function* agentFixtureRows(){
  const last=Date.UTC(2026,11,26);
  for(let d=0;d<365;d++){
    const date=last-(364-d)*DAY,weekday=new Date(date).getUTCDay();
    for(let p=0;p<demoProducts.length;p++)for(let u=0;u<6;u++){
      // Demo scenarios: AutoCAD/Civil 3D under 20% of bought seats; Revit Sep 2-23 only.
      if((p===1&&(d<249||d>270))||((p===0||p===1||p===2)&&u>0))continue;
      const person=(p*3+u)%36,device=(person*7+Math.floor(d/10)*5)%48,seed=(d*17+p*23+u*11)%97;
      if((weekday===0||weekday===6)&&seed%5!==0)continue;
      const first=96+(seed%48),length=4+seed%9,blocks=[[first,length],[first+length+3+(seed%9),3+seed%7]];
      for(const [start,len] of blocks)for(let i=0;i<len;i++){
        const slot=start+i;if(d===364&&slot>120)continue; // explicit fixture as-of 10:00 UTC
        const common={user_name:"DEMO-U"+String(person+1).padStart(2,"0"),executable_name:executableNames[p],sample_time:iso(date+slot*POLL_STEP),cpu_percent:(seed+i*7)%101};
        yield {...common,computer_name:demoDeviceName(device+1)};
        if(person%6===0&&i<3)yield {...common,computer_name:demoDeviceName(person/6+1,"VDI")};
      }
    }
  }
}
export function createAgentFixture(){return [...agentFixtureRows()]}
function* reportFixtureSteps(){
  const last=Date.UTC(2026,11,26),metrics=[];
  const row=(channel,c,dims,t,value,ref,definition="fixture-v1")=>{const provisional=day(t)===day(last);return {metric_id:c.metric,definition_version:definition,dimensions:dims,
    period:{from:iso(t),to:iso(t+POLL_STEP)},grain:"5m",value,unit:c.unit,quality:value===null?"unknown":provisional?"provisional":"confirmed",coverage:value===null?null:1,
    source:{source_id:c.source,channel_id:channel,source_record_refs:[ref],mapping_version:"fixture-v1",rule_version:definition,resolution_reason:"explicit-fixture-channel",revision:1},
    authorization_context:"fixture-only",computed_at:iso(last+10*3600000),day_status:provisional?"provisional":"closed",comparison_compatible:channel==="GUARD"||channel==="SESS-COUNT"}};
  // Presence, not PID or process count: even CPU = 0 means the executable was listed.
  let i=0;for(const r of agentFixtureRows()){
    const p=executableNames.indexOf(r.executable_name),t=Date.parse(r.sample_time)-POLL_STEP;
    metrics.push(row("POLL",channels.POLL,{product_id:demoProducts[p],user_id:r.user_name,device_id:r.computer_name},t,1,"fixture-agent-"+i++,"fixture-poll-presence-v2"));yield "report-process";
  }
  // Other channels retain independent examples. Never infer their runtime from POLL.
  for(let d=0;d<365;d++){
    const t=last-(364-d)*DAY+8*3600000;
    for(let p=0;p<demoProducts.length;p++)for(let u=0;u<6;u++){
      const person=(p*3+u)%36,device=(person*7+Math.floor(d/10)*5)%48;
      for(const [k,[channel,c]] of Object.entries(channels).entries()){
        if(channel==="POLL")continue;
        const seed=(d*17+p*23+u*11+k*7)%97,value=seed%19===0?null:Math.max(0,Math.round(3+2*Math.sin(d/4+p/2)+p%4+u%3+(seed%7-3)*.7)+(k===1?1:k===2?(seed%3)-1:seed%2));
        metrics.push(row(channel,c,{product_id:demoProducts[p],user_id:"DEMO-U"+String(person+1).padStart(2,"0"),device_id:demoDeviceName(device+1)},t,value,"fixture-report-"+d+"-"+p+"-"+u+"-"+k));yield "report-licenses";
      }
    }
  }
  return {data_mode:"fixture",business_day:day(last),metrics};
}
export function createReportFixture(){return parseFixtures(drainSteps(reportFixtureSteps()))}
// Validated and frozen by indexFixtureDataAsync before publication to UI.
export function createReportFixtureAsync(options){return runSteps(reportFixtureSteps(),options)}
const dimensions={overview:"product_id",programs:"product_id",users:"user_id",computers:"device_id",analytics:"product_id"};
// Read-only bounded cache for indexed, frozen fixture evidence. Mutable test input bypasses cache.
const reportCache=new WeakMap(),sharedPollSessions=new WeakMap();
const reportDiagnostics=new WeakMap(),dailySelections=new WeakMap();
function diagnostics(data){let d=reportDiagnostics.get(data);if(!d){d={hits:0,misses:0,evictions:0,computations:0,rowsProcessed:0,lastDurationMs:0,maxDurationMs:0,sessionCacheHits:0};reportDiagnostics.set(data,d)}return d}
export function getAnalyticsDiagnostics(data){
 const d=reportDiagnostics.get(data);const bucket=reportCache.get(data),sessions=sharedPollSessions.get(data);
 return Object.freeze({...(d??{hits:0,misses:0,evictions:0,computations:0,rowsProcessed:0,lastDurationMs:0,maxDurationMs:0,sessionCacheHits:0}),reportCacheEntries:bucket?.size??0,sessionCacheEntries:sessions?.size??0,dailySelection: Object.freeze(dailySelections.get(data)?.stats()??{hits:0,misses:0,entries:0,retained:0})});
}
export function clearAnalyticsCache(data){
 if(!data||typeof data!=="object")throw Error("Analytics snapshot required");
 reportCache.delete(data);sharedPollSessions.delete(data);reportDiagnostics.delete(data);dailySelections.delete(data);return true;
}

function cacheBucket(data){
  if(!isIndexedFixtureData(data))return null;
  let bucket=reportCache.get(data);if(!bucket){bucket=new Map();reportCache.set(data,bucket)}return bucket;
}

function freezeEvidence(value){if(value&&typeof value==="object"&&!Object.isFrozen(value)){for(const child of Object.values(value))freezeEvidence(child);Object.freeze(value)}return value}
function acc(){return {count:0,known:0,mean:0,positive:0,unknown:0,provisional:0,peak:null}}
function add(a,r,poll=false,slotKey=null){
  a.count++;if(r.day_status==="provisional")a.provisional++;
  if(r.value===null){a.unknown++;return}
  a.known++;if(r.value>0){a.positive++;if(poll){a.userSlots??=new Set();a.userSlots.add(slotKey)}}a.mean+=(r.value-a.mean)/a.known;a.peak=a.peak===null?r.value:Math.max(a.peak,r.value);
}
function result(a,poll=false){const {userSlots,...rest}=a;return {...rest,mean:a.known?a.mean:null,...(poll?{userMinutes:a.known?(userSlots?.size??0)*5:null}:{})}}
function get(map,key){if(!map.has(key))map.set(key,acc());return map.get(key)}
function selectReportRows(data,filters){
 if(!isIndexedFixtureData(data))return filterRows(data,filters);
 const start=Date.parse(filters.from),end=Date.parse(filters.to);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>365*DAY||day(start)!==filters.from||day(end)!==filters.to)return filterRows(data,filters);
 let cache=dailySelections.get(data);if(!cache){cache=createDailySelectionCache();dailySelections.set(data,cache)}
 const rows=[];for(let t=start;t<=end;t+=DAY){const date=day(t),key=JSON.stringify([filters.channel,filters.product,filters.user,filters.device,date]);const part=cache.select(key,()=>filterRows(data,{...filters,from:date,to:date}));for(const row of part)rows.push(row)}return rows;
}
export function buildReport(data,filters,view,onProgress=()=>{}){
  if(data.data_mode!=="fixture"||!Object.hasOwn(dimensions,view))throw Error("Fixture report view required");
  // Validate before any cache lookup; canonical OR scopes share one cache entry.
  filters=normalizeFilterPreset(filters);
  const bucket=cacheBucket(data),cacheKey=bucket?JSON.stringify([view,filters.channel,filters.product,filters.user,filters.device,filters.from,filters.to]):null;
  if(bucket?.has(cacheKey)){onProgress("cache");const hit=bucket.get(cacheKey);bucket.delete(cacheKey);bucket.set(cacheKey,hit);diagnostics(data).hits++;return hit}
  diagnostics(data).misses++;const started=typeof performance!=="undefined"?performance.now():Date.now();
  onProgress("filter");const rows=selectReportRows(data,filters),dimension=dimensions[view],daily=new Map(),group=new Map(),heat=new Map(),profiles=new Map(),cross=new Map(),crossCounts=new Map(),total=acc();
  const crossDimension=view==="programs"?"user_id":["users","computers"].includes(view)?"product_id":null;
  const unique={products:new Set(),users:new Set(),computers:new Set()};
  let knownClosed=0,knownPrelim=0,unknown=0,values=[],signature=null;
  const concurrent=new Map(),crossConcurrent=new Map();const identities=new Set();const poll=filters.channel==="POLL"&&rows.every(r=>r.definition_version==="fixture-poll-presence-v2");
  onProgress("aggregate",0,rows.length);let processed=0;
  for(const r of rows){
    if(++processed%8192===0)onProgress("aggregate",processed,rows.length);
    const date=r.period.from.slice(0,10),name=r.dimensions[dimension];
    if(r.source.channel_id!==filters.channel||r.source.source_id!==channels[filters.channel].source||r.metric_id!==channels[filters.channel].metric||r.unit!==channels[filters.channel].unit||r.authorization_context!=="fixture-only")throw Error("Incompatible report observation");
    const endpoint=Date.parse(r.period.to),semantics=[r.definition_version,r.grain,r.source.mapping_version,r.source.rule_version,endpoint-Date.parse(r.period.from)];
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
    if(poll&&dimension==="product_id"&&r.value!==null){const key=JSON.stringify([name,date]);let slots=concurrent.get(key);if(!slots){slots=new Map();concurrent.set(key,slots)}slots.set(endpoint,(slots.get(endpoint)??0)+(r.value>0?1:0))}
    const slotKey=poll&&r.value>0?JSON.stringify([r.dimensions.user_id,endpoint]):null;
    add(total,r,poll,slotKey);add(get(daily,date),r,poll,slotKey);add(get(group,name),r,poll,slotKey);add(get(heat,JSON.stringify([name,date])),r,poll,slotKey);
    if(!profiles.has(name))profiles.set(name,{products:new Set(),users:new Set(),computers:new Set(),days:new Set(),positiveDays:new Set()});
    if(crossDimension){const secondary=r.dimensions[crossDimension],key=JSON.stringify([name,secondary]);add(get(cross,key),r,poll,slotKey);crossCounts.set(secondary,(crossCounts.get(secondary)??0)+1);
      if(poll&&view==="programs"&&r.value!==null){let slots=crossConcurrent.get(key);if(!slots){slots=new Map();crossConcurrent.set(key,slots)}slots.set(endpoint,(slots.get(endpoint)??0)+(r.value>0?1:0))}
    }
    const profile=profiles.get(name);profile.products.add(r.dimensions.product_id);profile.users.add(r.dimensions.user_id);profile.computers.add(r.dimensions.device_id);profile.days.add(date);if(r.value!==null&&r.value>0)profile.positiveDays.add(date);
    unique.products.add(r.dimensions.product_id);unique.users.add(r.dimensions.user_id);unique.computers.add(r.dimensions.device_id);
    if(r.value===null)unknown++;else {values.push(r.value);if(r.day_status==="provisional")knownPrelim++;else knownClosed++}
  }
  const days=[];for(let t=Date.parse(filters.from);t<=Date.parse(filters.to);t+=DAY){if(days.length>=366)throw Error("Report range exceeds 366 days");days.push(day(t))}
  const trend=days.map(date=>({date,...result(daily.get(date)??acc(),poll)}));
  // The session estimator is independent of the report group dimension. Share only for immutable evidence.
  let usage=null;
  if(poll){onProgress("sessions");
    const sessionKey=bucket?JSON.stringify([filters.channel,filters.product,filters.user,filters.device,filters.from,filters.to]):null;
    let sessionBucket=bucket?sharedPollSessions.get(data):null;
    usage=sessionBucket?.get(sessionKey)??null;if(usage)diagnostics(data).sessionCacheHits++;
    if(!usage){
      usage=aggregatePollStream(rows,{collectSessions:true});
      if(bucket){
        if(!sessionBucket){sessionBucket=new Map();sharedPollSessions.set(data,sessionBucket)}
        if(sessionBucket.size>=6)sessionBucket.delete(sessionBucket.keys().next().value);
        sessionBucket.set(sessionKey,freezeEvidence(usage));
      }
    }
  }
  // Consume the existing session estimator once. Avoid retaining duplicate per-group session arrays.
  onProgress("matrices");const byGroup=new Map(),sessionByDay=new Map(),sessionByCross=new Map();
  if(usage)for(const s of usage.sessions){
    const [product,user,device]=JSON.parse(s.identity),dims={product_id:product,user_id:user,device_id:device},name=dims[dimension],date=s.start.slice(0,10),key=JSON.stringify([name,date]);
    byGroup.set(name,(byGroup.get(name)??0)+1);
    sessionByDay.set(key,(sessionByDay.get(key)??0)+1);
    if(crossDimension){const crossKey=JSON.stringify([name,dims[crossDimension]]);sessionByCross.set(crossKey,(sessionByCross.get(crossKey)??0)+1)}
  }
  const concurrentDaily=new Map();for(const [key,slots] of concurrent){const [name,date]=JSON.parse(key);const peaks=concurrentDaily.get(name)??[];peaks.push({date,peak:Math.max(...slots.values()),provisional:heat.get(key).provisional>0});concurrentDaily.set(name,peaks)}
  const groups=[...group].map(([name,a])=>{const sessionCount=byGroup.get(name)??0,observed=result(a,poll),dailyPeaks=(concurrentDaily.get(name)??[]).sort((x,y)=>x.date.localeCompare(y.date));return {name,...observed,dailyPeaks,concurrentPeak:dailyPeaks.length?Math.max(...dailyPeaks.map(x=>x.peak)):null,usage:poll?{deviceMinutes:a.known?a.positive*5:null,userMinutes:observed.userMinutes,sessionCount:a.known?sessionCount:null}:null,...Object.fromEntries(Object.entries(profiles.get(name)).map(([k,v])=>[k,v.size]))}}).sort((a,b)=>(poll?((view==="users"?b.usage.userMinutes:b.usage.deviceMinutes)??-1)-((view==="users"?a.usage.userMinutes:a.usage.deviceMinutes)??-1):(b.mean??-1)-(a.mean??-1))||a.name.localeCompare(b.name));
  const matrix=groups.slice(0,12).map(g=>({name:g.name,cells:days.map(date=>{const key=JSON.stringify([g.name,date]),c=result(heat.get(key)??acc(),poll);const slots=concurrent.get(key);return {...c,concurrentPeak:slots?.size?[...slots.values()].reduce((a,b)=>Math.max(a,b),0):null,sessionStarts:poll&&c.known?(sessionByDay.get(key)??0):null}})}));
  const crossColumns=[...crossCounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,12).map(([name])=>name);
  const crossMatrix=crossDimension?{dimension:crossDimension,columns:crossColumns,rows:groups.slice(0,12).map(g=>({name:g.name,cells:crossColumns.map(c=>{const key=JSON.stringify([g.name,c]),v=result(cross.get(key)??acc(),poll);const slots=crossConcurrent.get(key);return {...v,concurrentPeak:slots?.size?[...slots.values()].reduce((a,b)=>Math.max(a,b),0):null,sessionStarts:poll&&v.known?(sessionByCross.get(key)??0):null}})}))}:null;
  const report={view,dimension,crossMatrix,poll,usage,unit:channels[filters.channel].unit,rows:rows.length,total:result(total,poll),unique:Object.fromEntries(Object.entries(unique).map(([k,v])=>[k,v.size])),days,trend,groups,matrix,quality:{knownClosed,knownPrelim,unknown},values};
  if(bucket){if(bucket.size>=12){bucket.delete(bucket.keys().next().value);diagnostics(data).evictions++}bucket.set(cacheKey,freezeEvidence(report))}
  const diag=diagnostics(data);diag.computations++;diag.rowsProcessed+=rows.length;diag.lastDurationMs=Math.max(0,(typeof performance!=="undefined"?performance.now():Date.now())-started);diag.maxDurationMs=Math.max(diag.maxDurationMs,diag.lastDurationMs);
  return report;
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
  if(metric==="estimated-hours")return point.known?point.positive*5/60:null;
  if(metric==="estimated-user-hours"){
    if(!Object.hasOwn(point,"userMinutes")||(point.known?(!Number.isSafeInteger(point.userMinutes)||point.userMinutes<0||point.userMinutes%5!==0||point.userMinutes>point.positive*5):point.userMinutes!==null))throw Error("Invalid user union evidence");
    return point.userMinutes===null?null:point.userMinutes/60;
  }
  if(metric==="known-share")return point.count?100*point.known/point.count:null;
  if(metric==="positive-share")return point.known?100*point.positive/point.known:null;
  throw Error("Unknown report measure");
}
export function sampleQuantiles(values){
  if(!Array.isArray(values))throw Error("Invalid known samples");
  const counts=new Map();for(const v of values){if(!Number.isFinite(v)||v<0)throw Error("Invalid known samples");counts.set(v,(counts.get(v)||0)+1)}
  if(!values.length)return {p50:null,p95:null};
  let sum=0,p50=null,p95=null;const a=Math.ceil(.5*values.length),b=Math.ceil(.95*values.length);
  for(const [v,n] of [...counts].sort((x,y)=>x[0]-y[0])){sum+=n;if(p50===null&&sum>=a)p50=v;if(sum>=b){p95=v;break}}
  return {p50,p95};
}


// Descriptive sample statistics only; no person performance or license utilization inference.
export function describeReportSamples(values){
 if(!Array.isArray(values))throw Error("Invalid sample collection");
 let n=0,mean=0,m2=0,min=null,max=null;const frequencies=new Map();
 for(const x of values){
  if(!Number.isFinite(x)||x<0)throw Error("Invalid known sample");
  n++;const delta=x-mean;mean+=delta/n;m2+=delta*(x-mean);
  min=min===null?x:Math.min(min,x);max=max===null?x:Math.max(max,x);
  frequencies.set(x,(frequencies.get(x)??0)+1);
 }
 if(!n)return {count:0,min:null,max:null,mean:null,sampleStd:null,p25:null,p50:null,p75:null,p95:null,iqr:null};
 const ranks=[.25,.5,.75,.95].map(q=>Math.ceil(n*q));const quantiles=[],ordered=[...frequencies].sort((a,b)=>a[0]-b[0]);let seen=0;
 for(const [x,count] of ordered){seen+=count;while(quantiles.length<ranks.length&&seen>=ranks[quantiles.length])quantiles.push(x)}
 const [p25,p50,p75,p95]=quantiles;
 return {count:n,min,max,mean,sampleStd:n>1?Math.sqrt(Math.max(0,m2/(n-1))):null,p25,p50,p75,p95,iqr:p75-p25};
}

// Distinct report semantics: counts are received identities, never inferred time or capacity.
export function reportPresentation(m,lang="ru"){
  const en=lang==="en",L=(ru,enText)=>en?enText:ru,unique=m.unique;
  const count=(label,value)=>[label,value],active=m.groups.filter(g=>g.positive>0).length;
  const knownPct=m.rows?100*m.total.known/m.rows:null,positivePct=m.total.known?100*m.total.positive/m.total.known:null;
  const quantiles=sampleQuantiles(m.values);
  const common=[count(L("Получено наблюдений","Received observations"),m.rows),count(L("Предварительные","Provisional"),m.total.provisional)];
  const c={products:[L("ПО (разных)","Distinct software"),g=>g.products],users:[L("Пользователи","Users"),g=>g.users],computers:[L("Компьютеры","Computers"),g=>g.computers],days:[L("Дней со записями опроса","Days with poll records"),g=>g.days],positiveDays:[L("Дней с >0","Days with >0"),g=>g.positiveDays]};
  const profiles={
    overview:{group:L("Программа","Software"),ranking:L("Рейтинг ПО по среднему","Software ranking by mean"),heat:L("ПО × даты","Software × dates"),table:L("Сводка портфеля ПО","Software portfolio summary"),description:L("Общая картина портфеля ПО и полноты полученных наблюдений.","Portfolio overview and received observation quality."),columns:[c.users,c.computers],kpis:[count(L("Программы","Software"),unique.products),count(L("Пользователи","Users"),unique.users),count(L("Компьютеры","Computers"),unique.computers),count(L("Среднее известных","Mean of known"),m.total.mean)]},
    programs:{group:L("Программа","Software"),ranking:L("Рейтинг программ по среднему","Software ranking by mean"),heat:L("Активность программ по дням","Software activity by day"),table:L("Охват каждой программы","Reach per software"),description:L("Какие программы наблюдались, сколько разных пользователей и компьютеров связано с каждой.","Which software was observed and how many distinct users and computers are associated with each."),columns:[c.users,c.computers,c.days,c.positiveDays],kpis:[count(L("Программы в записях опроса","Observed software"),unique.products),count(L("ПО с положительными записями опроса","Software with positive poll records"),active),count(L("Пользователи ПО","Software users"),unique.users),count(L("Пик записи опроса","Peak snapshot"),m.total.peak)]},
    users:{group:L("Пользователь","User"),ranking:L("Пользователи по среднему записи опроса","Users by mean snapshot"),heat:L("Пользователи × дни","Users × days"),table:L("Профиль пользователя: ПО и ПК","User profile: software and PCs"),description:L("Изучение наблюдаемых пользователей и разнообразия используемых программ и устройств. Не оценка продуктивности.","Observed users and diversity of software and devices. Not a productivity assessment."),columns:[c.products,c.computers,c.days,c.positiveDays],kpis:[count(L("Пользователи в записях опроса","Observed users"),unique.users),count(L("Активные пользователи","Active users"),active),count(L("ПО на пользователя (среднее)","Mean distinct software per user"),m.groups.length?m.groups.reduce((s,g)=>s+g.products,0)/m.groups.length:null),count(L("Доля положительных известных, %","Positive share of known, %"),positivePct)]},
    computers:{group:L("Компьютер","Computer"),ranking:L("Компьютеры по среднему записи опроса","Computers by mean snapshot"),heat:L("Компьютеры × дни","Computers × days"),table:L("Профиль компьютера: ПО и пользователи","Computer profile: software and users"),description:L("Охват наблюдаемых рабочих станций, их программ и пользователей. Не загрузка CPU или инвентаризация всей сети.","Observed workstations, software and users. Not CPU load or a full network inventory."),columns:[c.products,c.users,c.days,c.positiveDays],kpis:[count(L("Компьютеры в записях опроса","Observed computers"),unique.computers),count(L("ПК с >0","Computers with >0"),active),count(L("ПО на ПК (среднее)","Mean distinct software per PC"),m.groups.length?m.groups.reduce((s,g)=>s+g.products,0)/m.groups.length:null),count(L("Пользователи ПК","Computer users"),unique.users)]},
    analytics:{group:L("Программа","Software"),ranking:L("Средние по ПО","Mean by software"),heat:L("ПО × дни: качество и значения","Software × days: quality and values"),table:L("Статистика наблюдений по ПО","Observation statistics by software"),description:L("Контроль полноты, неизвестных, предварительности и распределения показателей с раздельной сверкой каналов.","Completeness, unknown and provisional values, distribution and separate source review."),columns:[[L("Известные, %","Known, %"),g=>reportMeasure(g,"known-share")],[L("Положительные, %","Positive, %"),g=>reportMeasure(g,"positive-share")]],kpis:[count(L("Известные / полученные, %","Known / received, %"),knownPct),count(L("Неизвестные","Unknown"),m.total.unknown),count("P50",quantiles.p50),count("P95",quantiles.p95)]}
  };
  const p=profiles[m.view];if(!p)throw Error("Unknown report presentation");if(!m.poll)return {...p,kpis:[...p.kpis,...common]};
  const hrs=v=>v===null?null:v/60;
  return {...p,ranking:m.view==="users"?L("Расчётное время пользователей без наложений, ч","Estimated user hours without overlap"):L("Расчётное время ПО на ПК, ч","Estimated software-device hours"),columns:[...p.columns,[L("ПО×ПК, ч (оценка)","Software-device h (est.)"),g=>hrs(g.usage.deviceMinutes)],[L("Пользователи, ч (без наложений)","User h (overlap removed)"),g=>hrs(g.usage.userMinutes)],[L("Расчётные сеансы","Estimated sessions"),g=>g.usage.sessionCount]],kpis:[...p.kpis.slice(0,2),count(L("ПО×ПК, ч (оценка)","Software-device hours (est.)"),hrs(m.usage.deviceMinutes)),count(L("Пользователи, ч (без наложений)","User hours (overlap removed)"),hrs(m.usage.userMinutes)),count(L("Расчётные сеансы","Estimated sessions"),m.usage.sessionCount),...common]};
}

export function heatMeasure(cell,poll,mode,user=false){if(!["concurrent","sessions","hours","positive"].includes(mode))throw Error("Invalid heat metric");if(!cell.known)return null;if(poll&&mode==="concurrent"){if(!Number.isSafeInteger(cell.concurrentPeak)||cell.concurrentPeak<0)throw Error("Invalid concurrent presence");return cell.concurrentPeak}if(poll&&mode==="sessions"){if(!Number.isSafeInteger(cell.sessionStarts)||cell.sessionStarts<0)throw Error("Invalid session count");return cell.sessionStarts}if(poll&&mode==="hours")return reportMeasure(cell,user?"estimated-user-hours":"estimated-hours");if(!Number.isSafeInteger(cell.positive)||cell.positive<0)throw Error("Invalid observation count");return cell.positive}

export function periodConcurrentPeak(cells){let max=null;for(const cell of cells){const value=heatMeasure(cell,true,"concurrent");if(value!==null)max=max===null?value:Math.max(max,value)}return max}

// POLL v2 observes presence per product/user/device, not process IDs or license checkout.
export function dailyConcurrentPresence(data,filters,product,date){
 const rows=filterRows(data,{...filters,channel:"POLL",product,from:date,to:date}),slots=new Map();
 for(const r of rows){if(r.definition_version!=="fixture-poll-presence-v2")throw Error("Unsupported presence evidence");if(r.value===null)continue;const t=Date.parse(r.period.from);slots.set(t,(slots.get(t)??0)+(r.value>0?1:0))}
 const start=Date.parse(date),points=Array.from({length:288},(_,i)=>{const t=start+i*POLL_STEP;return {time:iso(t+POLL_STEP),value:slots.get(t)??null}});
 const software=new Map();
 for(const r of filterRows(data,{...filters,channel:"POLL",product:"",from:date,to:date})){if(r.definition_version!=="fixture-poll-presence-v2"||r.value===null)continue;const t=Date.parse(r.period.from);let counts=software.get(t);if(!counts){counts=new Map();software.set(t,counts)}if(r.value>0){const name=r.dimensions.product_id;counts.set(name,(counts.get(name)??0)+1)}}
 for(const p of points){const counts=software.get(Date.parse(p.time)-POLL_STEP);p.software=counts?[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])):null}
 const peak=slots.size?[...slots.values()].reduce((a,b)=>Math.max(a,b),0):null;return {points,peak,observed:slots.size};
}

 // Unique observed users across products and devices at each five-minute poll.
export function concurrentUsersByDay(data,filters){
 const days=new Map();
 for(const r of filterRows(data,filters)){
  if(r.source.channel_id!=="POLL"||r.definition_version!=="fixture-poll-presence-v2")throw Error("Unsupported user presence evidence");
  if(r.value===null)continue;
  const date=r.period.from.slice(0,10),slot=Date.parse(r.period.from);
  let slots=days.get(date);if(!slots){slots=new Map();days.set(date,slots)}
  let users=slots.get(slot);if(!users){users=new Set();slots.set(slot,users)}
  if(r.value>0)users.add(r.dimensions.user_id);
 }
 const result=[];
 for(let t=Date.parse(filters.from);t<=Date.parse(filters.to);t+=DAY){
  const date=day(t),slots=days.get(date)??new Map();
  const peak=slots.size?[...slots.values()].reduce((a,b)=>Math.max(a,b.size),0):null;
  result.push({date,peak,observed:slots.size,slots});
 }
 return result;
}
export function concurrentUserDayPoints(entry){
 const start=Date.parse(entry.date);
 return Array.from({length:288},(_,i)=>{const t=start+i*POLL_STEP,users=entry.slots.get(t);return {time:iso(t+POLL_STEP),count:users?users.size:null,users:users?[...users].sort():[]}});
}

export function concurrentComputersByDay(data,filters){
 const days=new Map();
 for(const r of filterRows(data,filters)){
  if(r.source.channel_id!=="POLL"||r.definition_version!=="fixture-poll-presence-v2")throw Error("Unsupported computer presence evidence");
  if(r.value===null)continue;
  const date=r.period.from.slice(0,10),slot=Date.parse(r.period.from);
  if(!days.has(date))days.set(date,new Map());const slots=days.get(date);
  if(!slots.has(slot))slots.set(slot,new Map());const devices=slots.get(slot);
  if(r.value>0){const id=r.dimensions.device_id;if(!devices.has(id))devices.set(id,new Set());devices.get(id).add(r.dimensions.product_id)}
 }
 const result=[];for(let t=Date.parse(filters.from);t<=Date.parse(filters.to);t+=DAY){const date=day(t),slots=days.get(date)??new Map();result.push({date,peak:slots.size?[...slots.values()].reduce((a,b)=>Math.max(a,b.size),0):null,observed:slots.size,slots})}return result;
}
export function concurrentComputerDayPoints(entry){
 const start=Date.parse(entry.date);return Array.from({length:288},(_,i)=>{const t=start+i*POLL_STEP,devices=entry.slots.get(t);return {time:iso(t+POLL_STEP),count:devices?devices.size:null,devices:devices?[...devices].map(([device,products])=>({device,products:[...products].sort()})).sort((a,b)=>a.device.localeCompare(b.device)):[]}});
}
