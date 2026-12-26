// Offline fixture-only dashboard configuration. No server identity, SQL, or live data.
export const channels = Object.freeze({
  "POLL": {source:"SRC-POLL",metric:"observed_process_count",unit:"process"},
  "GUARD": {source:"SRC-GUARD",metric:"active_session_observed",unit:"session"},
  "SESS-COUNT": {source:"SRC-SESS",metric:"active_session_observed",unit:"session"},
  "SESS-FLEX": {source:"SRC-SESS",metric:"license_used",unit:"license"}
});
export const defaultSettings=Object.freeze({chart:"c1",color:"#39b7bd",fontSize:13,xLabel:"",yLabel:"",legend:true,theme:"dark",pageSize:10,bins:8});
const keys=Object.keys(defaultSettings);
export function validateSettings(input,catalog){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k))) throw Error("Unknown setting");
  const s={...defaultSettings,...input};
  if(!catalog.some(x=>x.id===s.chart&&x.status==="fixture-renderer"))throw Error("Unsupported visualization / dataset");
  if(!/^#[0-9a-f]{6}$/i.test(s.color)||!Number.isInteger(s.fontSize)||s.fontSize<10||s.fontSize>24||
    !Number.isInteger(s.bins)||s.bins<2||s.bins>32||typeof s.legend!=="boolean"||!["dark","light","high-contrast"].includes(s.theme)||![5,10,20,50].includes(s.pageSize)||
    [s.xLabel,s.yLabel].some(x=>typeof x!=="string"||x.length>80||/[\u0000-\u001f]/.test(x)))throw Error("Invalid visual setting");
  return s;
}
export function effectiveSettings(scopes,catalog){return validateSettings(Object.assign({},...scopes),catalog)}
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
export function parseFixtures(data){
  if(data.data_mode!=="fixture"||!/^\d{4}-\d{2}-\d{2}$/.test(data.business_day)||!Array.isArray(data.metrics))throw Error("Fixture only");
  const seen=new Set();
  for(const r of data.metrics){
    const c=channels[r.source?.channel_id];
    const date=r.period?.from?.slice(0,10);
    const k=[r.source?.channel_id,r.dimensions?.product_id,r.period?.from].join("|");
    if(!c||r.source.source_id!==c.source||r.metric_id!==c.metric||r.unit!==c.unit||seen.has(k)||
      typeof r.dimensions?.product_id!=="string"||typeof r.dimensions?.user_id!=="string"||typeof r.dimensions?.device_id!=="string"||
      !Number.isFinite(Date.parse(r.period.from))||!Number.isFinite(Date.parse(r.period.to))||r.period.to<=r.period.from||
      !(r.value===null||(typeof r.value==="number"&&Number.isFinite(r.value)&&r.value>=0))||
      (date===data.business_day&&r.day_status!=="provisional"))throw Error("Invalid fixture metric");
    seen.add(k);
  }
  return data;
}
export function filterRows(data,{channel,product,user,device,from,to}){
  if(!(channel in channels)||!from||!to||from>to)throw Error("Invalid filters");
  return data.metrics.filter(r=>r.source.channel_id===channel&&(!product||r.dimensions.product_id===product)&&
    (!user||r.dimensions.user_id===user)&&(!device||r.dimensions.device_id===device)&&r.period.from.slice(0,10)>=from&&r.period.from.slice(0,10)<=to)
    .sort((a,b)=>a.period.from.localeCompare(b.period.from)||a.dimensions.product_id.localeCompare(b.dimensions.product_id));
}
export function summary(rows){
  const known=rows.filter(r=>r.value!==null);
  return {observations:rows.length,known:known.length,max:known.length?Math.max(...known.map(x=>x.value)):null,
    provisional:rows.filter(r=>r.day_status==="provisional").length};
}
export function compare(data,filters,a,b){
  const left=filterRows(data,{...filters,channel:a}),right=filterRows(data,{...filters,channel:b});
  const key=r=>[r.period.from,r.period.to,r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id,r.definition_version].join("|");
  const byKey=new Map(right.map(r=>[key(r),r]));const pairs=[];
  for(const x of left){
    const y=byKey.get(key(x));byKey.delete(key(x));
    const compatible=Boolean(y&&a!==b&&x.comparison_compatible&&y.comparison_compatible&&x.metric_id===y.metric_id&&x.unit===y.unit&&x.grain===y.grain&&typeof x.coverage==="number"&&x.coverage>0&&x.coverage<=1&&x.coverage===y.coverage);
    pairs.push({left:x,right:y??null,compatible,delta:compatible&&x.value!==null&&y.value!==null?y.value-x.value:null});
  }
  for(const y of byKey.values())pairs.push({left:null,right:y,compatible:false,delta:null});
  return pairs;
}
export function paginate(rows,page,size,sort="date"){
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
