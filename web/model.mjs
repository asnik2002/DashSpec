import {drainSteps,runSteps} from "./cooperative-work.mjs";
import {dimensionValues,dimensionPredicate,validDimension} from "./dimension-filters.mjs";
// Offline fixture-only dashboard configuration. No server identity, SQL, or live data.
export const channels = Object.freeze({
  "POLL": {source:"SRC-POLL",metric:"observed_process_count",unit:"process"},
  "GUARD": {source:"SRC-GUARD",metric:"active_session_observed",unit:"session"},
  "SESS-COUNT": {source:"SRC-SESS",metric:"active_session_observed",unit:"session"},
  "SESS-FLEX": {source:"SRC-SESS",metric:"license_used",unit:"license"}
});
export const defaultSettings=Object.freeze({chart:"c1",color:"#39b7bd",fontSize:13,xLabel:"",yLabel:"",legend:true,theme:"dark",pageSize:10,bins:8,densityBandwidth:null,cusumTarget:null,bulletTarget:80,chartHeight:300,annotation:""});
const keys=Object.keys(defaultSettings);
export function validateSettings(input,catalog){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k))) throw Error("Unknown setting");
  const s={...defaultSettings,...input};
  if(!catalog.some(x=>x.id===s.chart&&x.status==="fixture-renderer"))throw Error("Unsupported visualization / dataset");
  if(!/^#[0-9a-f]{6}$/i.test(s.color)||!Number.isInteger(s.fontSize)||s.fontSize<10||s.fontSize>24||
    !(s.densityBandwidth===null||(Number.isFinite(s.densityBandwidth)&&s.densityBandwidth>=1e-9&&s.densityBandwidth<=1e12))||
    !(s.cusumTarget===null||(Number.isFinite(s.cusumTarget)&&s.cusumTarget>=0&&s.cusumTarget<=1e12))||
    !Number.isFinite(s.bulletTarget)||s.bulletTarget<0||s.bulletTarget>100||
    !Number.isInteger(s.chartHeight)||s.chartHeight<240||s.chartHeight>720||s.chartHeight%20!==0||
    typeof s.annotation!=="string"||s.annotation.length>240||/[\u0000-\u001f\u007f]/.test(s.annotation)||
    !Number.isInteger(s.bins)||s.bins<2||s.bins>32||typeof s.legend!=="boolean"||!["dark","light","high-contrast"].includes(s.theme)||![5,10,20,50].includes(s.pageSize)||
    [s.xLabel,s.yLabel].some(x=>typeof x!=="string"||x.length>80||/[\u0000-\u001f]/.test(x)))throw Error("Invalid visual setting");
  if(s.chart==="c119"&&s.cusumTarget===null)throw Error("Explicit CUSUM target required");
  return s;
}
export function effectiveSettings(scopes,catalog){
  if(!Array.isArray(scopes)||scopes.some(s=>!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).some(k=>!keys.includes(k))))throw Error("Unknown setting scope");
  return validateSettings(Object.assign({},...scopes),catalog);
}
export function publish(history,draft,expectedVersion,catalog){
  const current=history.at(-1);
  if(!current||current.version!==expectedVersion)throw Error("Version conflict");
  return [...history,{version:current.version+1,settings:validateSettings(draft,catalog)}];
}
export function rollback(history,targetVersion,expectedVersion,catalog){
  const target=history.find(x=>x.version===targetVersion);
  if(!target)throw Error("Version not found");
  return publish(history,target.settings,expectedVersion,catalog);
}
export function decodeHistory(text,catalog){
  const x=JSON.parse(text);
  if(!Array.isArray(x)||!x.length||x.length>100||x.some((r,i)=>!r||r.version!==i+1||Object.keys(r).sort().join()!=="settings,version"))throw Error("Invalid history");
  return x.map(r=>({version:r.version,settings:validateSettings(r.settings,catalog)}));
}
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
function validDay(v){return typeof v==="string"&&dayPattern.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v}
function validUtc(v){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v)&&validDay(v.slice(0,10))&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19)}
const nonblank=v=>typeof v==="string"&&v.trim().length>0;
function* validateFixtureSteps(data){
  if(!data||data.data_mode!=="fixture"||!validDay(data.business_day)||!Array.isArray(data.metrics))throw Error("Fixture only");
  const seen=new Set();
  for(const r of data.metrics){
    const c=Object.hasOwn(channels,r?.source?.channel_id)?channels[r.source.channel_id]:null;
    const date=r?.period?.from?.slice?.(0,10);
    const k=JSON.stringify([r?.source?.channel_id,r?.dimensions?.product_id,r?.dimensions?.user_id,r?.dimensions?.device_id,r?.period?.from]);
    if(!c||r.authorization_context!=="fixture-only"||r.source.source_id!==c.source||r.metric_id!==c.metric||r.unit!==c.unit||seen.has(k)||
      !nonblank(r.dimensions?.product_id)||!nonblank(r.dimensions?.user_id)||!nonblank(r.dimensions?.device_id)||
      !validUtc(r.period?.from)||!validUtc(r.period?.to)||Date.parse(r.period.to)<=Date.parse(r.period.from)||
      !validUtc(r.computed_at)||!nonblank(r.grain)||!nonblank(r.definition_version)||typeof r.comparison_compatible!=="boolean"||
      !["confirmed","provisional","unknown","incomplete","conflict"].includes(r.quality)||
      !(r.coverage===null||(Number.isFinite(r.coverage)&&r.coverage>=0&&r.coverage<=1))||
      !["provisional","awaiting_close","closed","corrected","incomplete"].includes(r.day_status)||
      !Array.isArray(r.source.source_record_refs)||!r.source.source_record_refs.length||!r.source.source_record_refs.every(nonblank)||
      !nonblank(r.source.mapping_version)||!nonblank(r.source.rule_version)||!nonblank(r.source.resolution_reason)||
      !Number.isInteger(r.source.revision)||r.source.revision<0||
      !(r.value===null||(typeof r.value==="number"&&Number.isFinite(r.value)&&r.value>=0))||
      (date===data.business_day&&r.day_status!=="provisional"))throw Error("Invalid fixture metric");
    seen.add(k);yield "validate";
  }
  return data;
}
export function parseFixtures(data){return drainSteps(validateFixtureSteps(data))}
const fixtureIndexes=new WeakMap(),dimensionIndexes=new WeakMap();
const compareObservation=(a,b)=>a.period.from.localeCompare(b.period.from)||a.dimensions.product_id.localeCompare(b.dimensions.product_id);
// Explicit opt-in: validated, recursively frozen fixture snapshot; no stale cache for mutable callers.
export function isIndexedFixtureData(data){return fixtureIndexes.has(data)}
export function indexFixtureData(data){
 if(fixtureIndexes.has(data))return data;
 parseFixtures(data);
 const freeze=x=>{if(x&&typeof x==="object"){for(const value of Object.values(x))freeze(value);Object.freeze(x)}};
 freeze(data);const byChannel=new Map(Object.keys(channels).map(c=>[c,[]]));
 for(const r of data.metrics)byChannel.get(r.source.channel_id).push(r);
 for(const values of byChannel.values())values.sort(compareObservation);
 fixtureIndexes.set(data,byChannel);return data;
}
// First navigation can validate/index the full fixture without monopolizing the UI.
function* indexFixtureSteps(data){
 if(fixtureIndexes.has(data))return data;
 yield* validateFixtureSteps(data);
 const freeze=x=>{if(x&&typeof x==="object"){for(const value of Object.values(x))freeze(value);Object.freeze(x)}};
 const byDay=new Map(Object.keys(channels).map(c=>[c,new Map()]));
 for(const r of data.metrics){
  freeze(r);const days=byDay.get(r.source.channel_id),day=r.period.from.slice(0,10);
  if(!days.has(day))days.set(day,[]);days.get(day).push(r);yield "index";
 }
 const byChannel=new Map();
 for(const [channel,days] of byDay){
  const values=[];for(const day of [...days.keys()].sort()){
   const batch=days.get(day);batch.sort(compareObservation);
   for(const r of batch){values.push(r);yield "sort-index"}
  }byChannel.set(channel,values);
 }
 Object.freeze(data.metrics);for(const [key,value] of Object.entries(data))if(key!=="metrics")freeze(value);
 Object.freeze(data);fixtureIndexes.set(data,byChannel);return data
}
export function indexFixtureDataAsync(data,options){return runSteps(indexFixtureSteps(data),options)}
export function filterRows(data,{channel,product,user,device,from,to}){
  if(typeof channel!=="string"||!Object.hasOwn(channels,channel)||[product,user,device].some(v=>!validDimension(v))||!validDay(from)||!validDay(to)||from>to)throw Error("Invalid filters");
  const predicates=[dimensionPredicate(product),dimensionPredicate(user),dimensionPredicate(device,true)];
  const indexed=fixtureIndexes.get(data)?.get(channel);
  const matches=r=>predicates[0](r.dimensions.product_id)&&predicates[1](r.dimensions.user_id)&&predicates[2](r.dimensions.device_id);
  if(!indexed)return data.metrics.filter(r=>r.source.channel_id===channel&&matches(r)&&r.period.from.slice(0,10)>=from&&r.period.from.slice(0,10)<=to).sort(compareObservation);
  // Index positions rather than row references preserve original stable order even
  // when several OR groups contain observations with identical sort keys.
  const bound=(positions,date,upper)=>{let lo=0,hi=positions?.length??indexed.length;while(lo<hi){const mid=lo+Math.floor((hi-lo)/2),d=indexed[positions?positions[mid]:mid].period.from.slice(0,10);if(d<date||(upper&&d===date))lo=mid+1;else hi=mid}return lo};
  const first=bound(null,from,false),last=bound(null,to,true);
  let best=null,count=last-first;
  if(!count)return [];
  if(product||user||device){
    let maps=dimensionIndexes.get(indexed);if(!maps){maps=new Map();dimensionIndexes.set(indexed,maps)}
    for(const [key,value] of [["product_id",product],["user_id",user],["device_id",device]]){
      const values=dimensionValues(value);
      if(!values.length||(key==="device_id"&&values.some(v=>v.startsWith("@contains:"))))continue;
      let map=maps.get(key);
      if(!map){map=new Map();for(let i=0;i<indexed.length;i++){const id=indexed[i].dimensions[key];let group=map.get(id);if(!group)map.set(id,group=[]);group.push(i)}maps.set(key,map)}
      const ranges=values.map(v=>{const positions=map.get(v)??[];return {positions,lo:bound(positions,from,false),hi:bound(positions,to,true)}}).filter(r=>r.hi>r.lo);
      const size=ranges.reduce((n,r)=>n+r.hi-r.lo,0);
      if(size<count){count=size;best=ranges}
      if(!count)return [];
    }
  }
  const result=[];
  if(best===null){for(let i=first;i<last;i++){const r=indexed[i];if(matches(r))result.push(r)}}
  else if(best.length===1){const {positions,lo,hi}=best[0];for(let i=lo;i<hi;i++){const r=indexed[positions[i]];if(matches(r))result.push(r)}}
  else{
    const positions=[];for(const range of best)for(let i=range.lo;i<range.hi;i++)positions.push(range.positions[i]);
    positions.sort((a,b)=>a-b);
    for(const i of positions){const r=indexed[i];if(matches(r))result.push(r)}
  }
  return result;
}
export function summary(rows){
  let known=0,mean=0,max=null,provisional=0;
  for(const r of rows){
    if(r.value!==null){known++;mean+=(r.value-mean)/known;max=Math.max(max??0,r.value)}
    if(r.day_status==="provisional")provisional++;
  }
  return {observations:rows.length,known,mean:known?mean:null,max,provisional};
}
export function compare(data,filters,a,b){
  const left=filterRows(data,{...filters,channel:a}),right=filterRows(data,{...filters,channel:b});
  const key=r=>JSON.stringify([r.period.from,r.period.to,r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id,r.definition_version]);
  const byKey=new Map(right.map(r=>[key(r),r]));const pairs=[];
  for(const x of left){
    const identity=key(x),y=byKey.get(identity);byKey.delete(identity);
    const compatible=Boolean(y&&a!==b&&x.comparison_compatible&&y.comparison_compatible&&x.metric_id===y.metric_id&&x.unit===y.unit&&x.grain===y.grain&&x.source.source_id===channels[a].source&&y.source.source_id===channels[b].source&&x.source.mapping_version===y.source.mapping_version&&x.source.rule_version===y.source.rule_version&&x.authorization_context==="fixture-only"&&y.authorization_context==="fixture-only"&&typeof x.coverage==="number"&&x.coverage>0&&x.coverage<=1&&x.coverage===y.coverage&&["confirmed","provisional"].includes(x.quality)&&["confirmed","provisional"].includes(y.quality));
    pairs.push({left:x,right:y??null,compatible,delta:compatible&&x.value!==null&&y.value!==null?y.value-x.value:null});
  }
  for(const y of byKey.values())pairs.push({left:null,right:y,compatible:false,delta:null});
  return pairs;
}
export function paginate(rows,page,size,sort="date"){
  if(!Number.isSafeInteger(page)||!Number.isSafeInteger(size)||size<1||size>500)throw Error("Invalid page bounds");
  const copy=[...rows];
  if(sort==="value")copy.sort((a,b)=>a.value===null?b.value===null?0:1:b.value===null?-1:b.value-a.value);
  else if(sort!=="date")throw Error("Invalid sort");
  const pages=Math.max(1,Math.ceil(copy.length/size));const index=Math.min(Math.max(0,page),pages-1);
  return {items:copy.slice(index*size,(index+1)*size),index,pages};
}
export function exportFixtureCsv(data,filters,settingsVersion){
  // Only source-specific fixture rows; never export arbitrary DOM or live data.
  const rows=filterRows(parseFixtures(data),filters);
  if(!Number.isInteger(settingsVersion)||settingsVersion<1)throw Error("Invalid configuration version");
  const headings=["data_mode","settings_version","metric","definition_version","from_utc","to_utc","product","user","device","value","unit","source","channel","day_status","quality","coverage","computed_at","mapping_version","rule_version","revision","record_refs"];
  const quote=v=>{
    if(v===null||v===undefined)return '""';
    let s=String(v);
    // Guard spreadsheet formula injection in textual fields; numbers are typed separately.
    if(typeof v==="string"&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  const csv=[headings,...rows.map(r=>["fixture",settingsVersion,r.metric_id,r.definition_version,r.period.from,r.period.to,r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id,r.value,r.unit,r.source.source_id,r.source.channel_id,r.day_status,r.quality,r.coverage,r.computed_at,r.source.mapping_version,r.source.rule_version,r.source.revision,r.source.source_record_refs.join("|")])];
  return "\uFEFF"+csv.map(row=>row.map(quote).join(",")).join("\r\n")+"\r\n";
}

// Distribution of existing observations; missing is counted separately, never as zero.
export function histogram(values,bins){
  if(!Array.isArray(values)||!Number.isInteger(bins)||bins<2||bins>32||values.some(v=>v!==null&&(!Number.isFinite(v)||v<0)))throw Error("Invalid distribution");
  let min=Infinity,max=-Infinity,missing=0;
  for(const v of values){if(v===null){missing++;continue}min=Math.min(min,v);max=Math.max(max,v)}
  if(min===Infinity)return {bins:[],missing};
  if(min===max)return {bins:[{lower:min,upper:max,count:values.length-missing}],missing};
  const width=(max-min)/bins;
  if(width===0)throw Error("Distribution precision unsupported");
  const result=Array.from({length:bins},(_,i)=>({lower:min+i*width,upper:i===bins-1?max:min+(i+1)*width,count:0}));
  for(const v of values)if(v!==null)result[Math.min(bins-1,Math.floor((v-min)/width))].count++;
  return {bins:result,missing};
}

// Distribution views use observed samples only; no interpolation of time or missing observations.
function sortedSamples(values){
  if(!Array.isArray(values)||values.some(v=>v!==null&&(!Number.isFinite(v)||v<0)))throw Error("Invalid samples");
  return {known:values.filter(v=>v!==null).sort((a,b)=>a-b),missing:values.filter(v=>v===null).length};
}
export function ecdf(values){
  const {known,missing}=sortedSamples(values),points=[];
  for(let i=0;i<known.length;i++){
    if(i===known.length-1||known[i]!==known[i+1])points.push({x:known[i],fraction:(i+1)/known.length});
  }
  return {points,known:known.length,missing};
}
export function boxSummary(values){
  const {known,missing}=sortedSamples(values),n=known.length;
  if(!n)return {known:0,missing,summary:null};
  // Linear quantiles (type 7); Tukey 1.5 IQR fences, whiskers at observed values.
  const quantile=p=>{const i=(n-1)*p,j=Math.floor(i);return known[j]+(known[Math.min(j+1,n-1)]-known[j])*(i-j)};
  const q1=quantile(.25),median=quantile(.5),q3=quantile(.75),iqr=q3-q1;
  const lowerFence=q1-1.5*iqr,upperFence=q3+1.5*iqr;
  const inside=known.filter(v=>v>=lowerFence&&v<=upperFence);
  return {known:n,missing,summary:{q1,median,q3,lower:inside[0],upper:inside.at(-1),
    outliers:known.filter(v=>v<lowerFence||v>upperFence),min:known[0],max:known.at(-1)}};
}


// Portable fixture preview only. A foreign version never overwrites local history.
export function exportConfig(settings,version,catalog){
  if(!Number.isInteger(version)||version<1)throw Error("Invalid configuration version");
  return JSON.stringify({format:"dashspec.fixture.config",schemaVersion:1,sourceVersion:version,settings:validateSettings(settings,catalog)},null,2);
}
export function importConfig(text,catalog){
  if(typeof text!=="string"||text.length>16384)throw Error("Configuration exceeds size limit");
  const doc=JSON.parse(text);
  if(!doc||typeof doc!=="object"||Array.isArray(doc)||Object.keys(doc).sort().join(",")!=="format,schemaVersion,settings,sourceVersion"||
    doc.format!=="dashspec.fixture.config"||doc.schemaVersion!==1||!Number.isInteger(doc.sourceVersion)||doc.sourceVersion<1)
    throw Error("Unsupported configuration format");
  return {sourceVersion:doc.sourceVersion,settings:validateSettings(doc.settings,catalog)};
}

// The fixture renderer never silently concatenates multiple scopes, grains or definitions.
// A matrix may vary product only; no implicit aggregation across users/devices.
export function assertCompatibleChartRows(rows,{matrix=false}={}){
  if(!Array.isArray(rows))throw Error("Invalid chart rows");
  const keys=new Set(rows.map(r=>JSON.stringify([r.source?.source_id,r.source?.channel_id,r.metric_id,r.unit,
    r.definition_version,r.grain,r.source?.mapping_version,r.source?.rule_version,
    matrix?null:r.dimensions?.product_id,r.dimensions?.user_id,r.dimensions?.device_id])));
  if(keys.size>1)throw Error("Mixed series scope, metric, grain or revision rules; filter or explicitly aggregate");
  return rows;
}

// Named local fixture snapshots. Restoring is preview-only, never changes authorization or history.
const bookmarkFields=["channel","product","user","device","from","to"];
function exactObject(x,fields){return x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===[...fields].sort().join(",")}
function validateBookmark(item,data,catalog){
  if(!exactObject(item,["name","filters","settings","sourceVersion"])||
    typeof item.name!=="string"||item.name!==item.name.trim()||!item.name||item.name.length>60||/[\u0000-\u001f\u007f]/.test(item.name)||
    !Number.isSafeInteger(item.sourceVersion)||item.sourceVersion<1||!exactObject(item.filters,bookmarkFields)||
    bookmarkFields.some(k=>["product","user","device"].includes(k)?!validDimension(item.filters[k]):typeof item.filters[k]!=="string"||item.filters[k].length>200))throw Error("Invalid bookmark");
  const dataset=parseFixtures(data),f={...item.filters};
  // Filter validation plus nonempty result: a stale scope must never silently fall back to All.
  if(!filterRows(dataset,f).length)throw Error("Bookmark scope unavailable");
  return {name:item.name,filters:f,settings:validateSettings(item.settings,catalog),sourceVersion:item.sourceVersion};
}
export function decodeBookmarks(raw,data,catalog){
  if(typeof raw!=="string"||raw.length>65536)throw Error("Bookmark storage limit");
  const x=JSON.parse(raw);
  if(!exactObject(x,["format","schemaVersion","items"])||x.format!=="dashspec.fixture.bookmarks"||x.schemaVersion!==1||!Array.isArray(x.items)||x.items.length>30)throw Error("Invalid bookmarks");
  const items=x.items.map(b=>validateBookmark(b,data,catalog));
  if(new Set(items.map(b=>b.name)).size!==items.length)throw Error("Duplicate bookmark name");
  return items;
}
export function encodeBookmarks(items,data,catalog){
  const raw=JSON.stringify({format:"dashspec.fixture.bookmarks",schemaVersion:1,items});
  decodeBookmarks(raw,data,catalog);
  return raw;
}
export function saveBookmark(items,item,data,catalog){
  const clean=decodeBookmarks(encodeBookmarks(items,data,catalog),data,catalog),next=validateBookmark(item,data,catalog);
  if(clean.some(x=>x.name===next.name))throw Error("Bookmark name already exists");
  const result=[...clean,next];
  encodeBookmarks(result,data,catalog);
  return result;
}
export function restoreBookmark(items,name,data,catalog){
  const clean=decodeBookmarks(encodeBookmarks(items,data,catalog),data,catalog);
  const selected=clean.find(x=>x.name===name);
  if(!selected)throw Error("Bookmark not available");
  return selected;
}

// Narrowing only: no interactive chart action may broaden the selected source/scope.
// Both functions operate on the validated synthetic fixture and return new filter objects.
export function narrowFilters(data,current,patch){
  if(!patch||typeof patch!=="object"||Array.isArray(patch)||Object.keys(patch).some(k=>!["product","user","device","from","to"].includes(k)))throw Error("Unsupported drill action");
  const source=parseFixtures(data),before=filterRows(source,current);
  const next={channel:current.channel,product:current.product,user:current.user,device:current.device,from:current.from,to:current.to,...patch};
  for(const key of ["product","user","device"]){const beforeValues=dimensionValues(current[key]),afterValues=dimensionValues(next[key]);if(!beforeValues.length)continue;
    const match=dimensionPredicate(current[key],key==="device");if(!afterValues.length||afterValues.some(v=>!beforeValues.includes(v)&&(key!=="device"||v.startsWith("@contains:")||!match(v))))throw Error("Drill cannot change an existing scope");
  }
  if(!validDay(next.from)||!validDay(next.to)||next.from<current.from||next.to>current.to)throw Error("Drill cannot expand date range");
  const after=filterRows(source,next);
  if(!after.length||!after.every(r=>before.includes(r)))throw Error("Drill scope unavailable");
  return next;
}
export function drillObservation(data,current,observation){
  // Resolve through currently visible rows, not a caller-provided dimension or channel.
  const before=filterRows(parseFixtures(data),current);
  const key=r=>JSON.stringify([r?.source?.source_id,r?.source?.channel_id,r?.period?.from,r?.period?.to,
    r?.dimensions?.product_id,r?.dimensions?.user_id,r?.dimensions?.device_id,r?.metric_id,r?.definition_version,r?.source?.revision]);
  const found=before.find(r=>key(r)===key(observation));
  if(!found)throw Error("Observation not visible in current scope");
  const day=found.period.from.slice(0,10);
  return narrowFilters(data,current,{product:found.dimensions.product_id,user:found.dimensions.user_id,device:found.dimensions.device_id,from:day,to:day});
}
