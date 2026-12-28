import {dimensionPredicate,dimensionValues} from "./dimension-filters.mjs";
// Derived fixture session timeline: no inferred vendor sessions or entitlement.
import {POLL_STEP} from "./poll-usage.mjs";
const DAY=24*60*60*1000;
export function prepareGanttDay(sessions,date,onProgress){
 const start=Date.parse(date+"T00:00:00Z"),end=start+DAY;
 if(!Array.isArray(sessions)||typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==date)throw Error("Invalid Gantt window");
 const lanes=new Map(),identities=new Map(),keys=new WeakMap(),dates=new Map(),isoDates=new Map();const isoDate=ms=>{if(isoDates.has(ms))return isoDates.get(ms);const value=new Date(ms).toISOString();if(isoDates.size<16384)isoDates.set(ms,value);return value};const parseDate=value=>{if(typeof value!=="string")return Date.parse(value);if(dates.has(value))return dates.get(value);const ms=Date.parse(value);if(dates.size<16384&&Number.isFinite(ms))dates.set(value,ms);return ms};let intervals=0,processed=0;
 for(const s of sessions){if(onProgress&&++processed%10000===0)onProgress({phase:"scan",processed,total:sessions.length});
  const a=parseDate(s.start),b=parseDate(s.end),identity=identities.get(s.identity)??JSON.parse(s.identity);
  if(!Array.isArray(identity)||identity.length!==3||!identity.every(x=>typeof x==="string"&&x.trim())||!Number.isFinite(a)||!Number.isFinite(b)||a%POLL_STEP||b%POLL_STEP||b<=a||s.minutes!==(b-a)/60000||typeof s.preliminary!=="boolean")throw Error("Invalid estimated session");if(!identities.has(s.identity)&&identities.size<10000)identities.set(s.identity,identity);
  if(a>=end||b<=start)continue;
  const [product,user,device]=identity;let key=keys.get(identity);if(key===undefined){key=JSON.stringify(identity);keys.set(identity,key)}const lo=Math.max(a,start),hi=Math.min(b,end);
  if(!lanes.has(key))lanes.set(key,{key,product,user,device,intervals:[]});
  lanes.get(key).intervals.push({start:isoDate(lo),end:isoDate(hi),startMs:lo,endMs:hi,left:(lo-start)/DAY*100,width:(hi-lo)/DAY*100,minutes:(hi-lo)/60000,preliminary:s.preliminary,clippedStart:a<start,clippedEnd:b>end});intervals++;
 }
 onProgress?.({phase:"finalize",processed:sessions.length,total:sessions.length});
 const sorted=[...lanes.values()].sort((a,b)=>a.key.localeCompare(b.key));
 for(const lane of sorted){if(lane.intervals.some((v,i,arr)=>i>0&&v.start<arr[i-1].start))lane.intervals.sort((a,b)=>a.start.localeCompare(b.start));for(let i=1;i<lane.intervals.length;i++)if(lane.intervals[i].start<lane.intervals[i-1].end)throw Error("Overlapping estimates for same identity")}
 return {date,lanes:sorted,intervals};
}
export function pageGanttDay(model,{page=0,size=25}={}){
 if(!Number.isSafeInteger(page)||page<0||!Number.isInteger(size)||size<1||size>100)throw Error("Invalid Gantt window");
 const {date,lanes,intervals}=model,pages=Math.max(1,Math.ceil(lanes.length/size)),index=Math.min(page,pages-1);
 return {date,lanes:lanes.slice(index*size,(index+1)*size),totalLanes:lanes.length,intervals,pages,index};
}
export function ganttDay(sessions,date,options){return pageGanttDay(prepareGanttDay(sessions,date),options)}


export function ganttCsv(model){
 const cell=value=>{let s=String(value??"");if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const rows=[["product","user","device","start_utc","end_utc","minutes","preliminary","clipped_start","clipped_end"]];
 for(const lane of model.lanes)for(const s of lane.intervals)rows.push([lane.product,lane.user,lane.device,s.start,s.end,s.minutes,s.preliminary,s.clippedStart,s.clippedEnd]);
 return "\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n";
}

export function ganttRangeStats(model,from,to){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>1440||from>=to)throw Error("Invalid selection");
 const start=Date.parse(model.date+"T00:00:00Z"),lo=start+from*60000,hi=start+to*60000;
 let minutes=0,preliminaryMinutes=0,intervals=0,identities=0;const events=new Float64Array(to-from+1),products=new Map();
 // Prepared POLL intervals have integer-minute UTC endpoints.
 // Bound dense product storage; high-cardinality catalogues use sparse maps.
 const makeEvents=()=>products.size<128?new Float64Array(to-from+1):new Map();
 const add=(items,a,b)=>{if(items instanceof Map){items.set(a,(items.get(a)??0)+1);items.set(b,(items.get(b)??0)-1)}else{items[a]++;items[b]--}};
 for(const lane of model.lanes){
  let active=false,productEvents=products.get(lane.product);const rows=lane.intervals;
  // Avoid allocating a temporary visible-interval array for every lane.
  let first=0,last=rows.length;
  if(from!==0)while(first<last){const mid=(first+last)>>>1;if((rows[mid].endMs??Date.parse(rows[mid].end))<=lo)first=mid+1;else last=mid}
  for(let i=first;i<rows.length;i++){
   const s=rows[i],rawStart=s.startMs??Date.parse(s.start);if(rawStart>=hi)break;
   const a=(Math.max(lo,rawStart)-lo)/60000,b=(Math.min(hi,s.endMs??Date.parse(s.end))-lo)/60000,overlap=b-a;
   if(overlap<=0)continue;
   active=true;intervals++;minutes+=overlap;if(s.preliminary)preliminaryMinutes+=overlap;
   events[a]++;events[b]--;if(!productEvents){productEvents=makeEvents();products.set(lane.product,productEvents)}add(productEvents,a,b);
  }
  if(active)identities++;
 }
 const peak=items=>{let active=0,max=0;if(items instanceof Map){for(const [,delta] of [...items].sort((a,b)=>a[0]-b[0])){active+=delta;if(active>max)max=active}}else for(let i=0;i<items.length;i++){active+=items[i];if(active>max)max=active}return max};
 return {from,to,minutes,preliminaryMinutes,intervals,identities,peakConcurrentIdentities:peak(events),productPeaks:[...products].map(([product,items])=>({product,peak:peak(items)})).sort((a,b)=>b.peak-a.peak||a.product.localeCompare(b.product))};
}

export function ganttRangeExport(model,from,to,format="both"){
 if(!["both","csv","json"].includes(format))throw Error("Invalid export format");
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>1440||from>=to)throw Error("Invalid selection");
 const result={};
 // JSON statistics must not materialize interval rows or build a discarded CSV.
 if(format!=="csv"){const stats=ganttRangeStats(model,from,to);result.summary=JSON.stringify({date:model.date,source:"estimated POLL identities; not license consumption",...stats},null,2)}
 if(format!=="json"){
  const day=Date.parse(model.date+"T00:00:00Z"),lo=day+from*60000,hi=day+to*60000;
 const lanes=model.lanes.map(lane=>({...lane,intervals:ganttVisibleIntervals(lane,lo,hi).flatMap(s=>{const a=Math.max(lo,(s.startMs??Date.parse(s.start))),b=Math.min(hi,(s.endMs??Date.parse(s.end)));return b>a?[{...s,start:new Date(a).toISOString(),end:new Date(b).toISOString(),startMs:a,endMs:b,minutes:(b-a)/60000,left:(a-day)/DAY*100,width:(b-a)/DAY*100,clippedStart:s.clippedStart||a>(s.startMs??Date.parse(s.start)),clippedEnd:s.clippedEnd||b<(s.endMs??Date.parse(s.end))}]:[]})})).filter(lane=>lane.intervals.length);
  result.csv=ganttCsv({lanes});
 }
 return result;
}

export function ganttCapacityComparison(stats,products=[]){
 const catalog=new Map(),duplicates=new Set();
 for(const p of products){if(typeof p?.product!=="string")continue;if(catalog.has(p.product))duplicates.add(p.product);catalog.set(p.product,p)}
 return stats.productPeaks.map(({product,peak})=>{const p=catalog.get(product),purchased=!duplicates.has(product)&&Number.isSafeInteger(p?.purchased)&&p.purchased>=0?p.purchased:null,source=purchased===null?"unknown":p.status==="fixture-synthetic-entitlement"?"synthetic":"catalog";return {product,peak,purchased,source,potentialGap:purchased===null?null:Math.max(0,peak-purchased),confirmedLicenseDemand:null}});
}

export function prepareGanttRange(sessions,startDate,endDate,onProgress){
 const start=Date.parse(startDate+"T00:00:00Z"),end=Date.parse(endDate+"T00:00:00Z")+DAY;
 if(!Array.isArray(sessions)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||new Date(start).toISOString().slice(0,10)!==startDate||new Date(end-DAY).toISOString().slice(0,10)!==endDate)throw Error("Invalid Gantt range");
 const lanes=new Map(),identities=new Map(),keys=new WeakMap(),dates=new Map(),isoDates=new Map();const isoDate=ms=>{if(isoDates.has(ms))return isoDates.get(ms);const value=new Date(ms).toISOString();if(isoDates.size<16384)isoDates.set(ms,value);return value};const parseDate=value=>{if(typeof value!=="string")return Date.parse(value);if(dates.has(value))return dates.get(value);const ms=Date.parse(value);if(dates.size<16384&&Number.isFinite(ms))dates.set(value,ms);return ms};let intervals=0,processed=0;
 for(const s of sessions){if(onProgress&&++processed%10000===0)onProgress({phase:"scan",processed,total:sessions.length});const a=parseDate(s.start),b=parseDate(s.end),identity=identities.get(s.identity)??JSON.parse(s.identity);if(!Array.isArray(identity)||identity.length!==3||!identity.every(x=>typeof x==="string"&&x.trim())||!Number.isFinite(a)||!Number.isFinite(b)||a%POLL_STEP||b%POLL_STEP||b<=a||s.minutes!==(b-a)/60000||typeof s.preliminary!=="boolean")throw Error("Invalid estimated session");if(!identities.has(s.identity)&&identities.size<10000)identities.set(s.identity,identity);if(a>=end||b<=start)continue;const [product,user,device]=identity;let key=keys.get(identity);if(key===undefined){key=JSON.stringify(identity);keys.set(identity,key)}const lo=Math.max(a,start),hi=Math.min(b,end);if(!lanes.has(key))lanes.set(key,{key,product,user,device,intervals:[]});lanes.get(key).intervals.push({start:isoDate(lo),end:isoDate(hi),startMs:lo,endMs:hi,left:(lo-start)/(end-start)*100,width:(hi-lo)/(end-start)*100,minutes:(hi-lo)/60000,preliminary:s.preliminary,clippedStart:a<start,clippedEnd:b>end});intervals++}
 onProgress?.({phase:"finalize",processed:sessions.length,total:sessions.length});
 const sorted=[...lanes.values()].sort((a,b)=>a.key.localeCompare(b.key));const dimensions={product:new Map(),user:new Map(),device:new Map()};for(const lane of sorted){if(lane.intervals.some((v,i,arr)=>i>0&&v.start<arr[i-1].start))lane.intervals.sort((a,b)=>a.start.localeCompare(b.start));for(let i=1;i<lane.intervals.length;i++)if(lane.intervals[i].start<lane.intervals[i-1].end)throw Error("Overlapping estimates for same identity");for(const field of Object.keys(dimensions)){const value=lane[field];if(!dimensions[field].has(value))dimensions[field].set(value,[]);dimensions[field].get(value).push(lane)}}
 const laneByKey=new Map(sorted.map(lane=>[lane.key,lane]));const index=Object.fromEntries(Object.entries(dimensions).map(([field,map])=>[field,new Map([...map].map(([value,items])=>[value,items.map(x=>x.key)]))]));
 return {startDate,endDate,days:(end-start)/DAY,lanes:sorted,intervals,index,laneByKey};
}
export function pageGanttRange(model,{page=0,size=25}={}){if(!Number.isSafeInteger(page)||page<0||!Number.isInteger(size)||size<1||size>100)throw Error("Invalid Gantt window");const pages=Math.max(1,Math.ceil(model.lanes.length/size)),index=Math.min(page,pages-1);return {...model,lanes:model.lanes.slice(index*size,(index+1)*size),totalLanes:model.lanes.length,pages,index}}

export function ganttCalendarBounds(anchor,mode){
 const t=Date.parse(anchor+"T00:00:00Z");if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==anchor)throw Error("Invalid anchor");
 const a=new Date(t),b=new Date(t);
 switch(mode){case "week":a.setUTCDate(a.getUTCDate()-((a.getUTCDay()+6)%7));b.setTime(a.getTime()+6*DAY);break;case "month":a.setUTCDate(1);b.setTime(a.getTime());b.setUTCMonth(b.getUTCMonth()+1);b.setUTCDate(0);break;case "quarter":a.setUTCDate(1);a.setUTCMonth(Math.floor(a.getUTCMonth()/3)*3);b.setTime(a.getTime());b.setUTCMonth(b.getUTCMonth()+3);b.setUTCDate(0);break;case "year":a.setUTCMonth(0,1);b.setUTCMonth(11,31);break;default:throw Error("Invalid calendar mode")}
 return {from:a.toISOString().slice(0,10),to:b.toISOString().slice(0,10)};
}

const displayBinCache=new WeakMap();

export function ganttVisibleIntervals(lane,fromMs,toMs){
 if(!lane||!Array.isArray(lane.intervals)||!Number.isFinite(fromMs)||!Number.isFinite(toMs)||toMs<=fromMs)throw Error("Invalid timeline query");
 const rows=lane.intervals,loOf=x=>x.startMs??Date.parse(x.start),hiOf=x=>x.endMs??Date.parse(x.end);
 let lo=0,hi=rows.length;
 while(lo<hi){const mid=(lo+hi)>>>1;if(hiOf(rows[mid])<=fromMs)lo=mid+1;else hi=mid}
 const out=[];for(let i=lo;i<rows.length;i++){const item=rows[i],start=loOf(item);if(start>=toMs)break;if(hiOf(item)>fromMs)out.push(item)}
 return out;
}

export function ganttDisplayBins(lane,model,maxBins=240){
 if(!Number.isInteger(maxBins)||maxBins<1||maxBins>2000)throw Error("Invalid bin count");
 let byModel=displayBinCache.get(lane);if(!byModel){byModel=new WeakMap();displayBinCache.set(lane,byModel)}let bySize=byModel.get(model);if(!bySize){bySize=new Map();byModel.set(model,bySize)}if(bySize.has(maxBins))return bySize.get(maxBins);
 const start=Date.parse(model.startDate+"T00:00:00Z"),duration=model.days*DAY,step=duration/maxBins;
 if(!Number.isFinite(start)||!Number.isFinite(duration)||duration<=0)throw Error("Invalid display range");
 const minutes=new Float64Array(maxBins),preliminary=new Float64Array(maxBins);
 for(const s of ganttVisibleIntervals(lane,start,start+duration)){const a=Math.max(0,(s.startMs??Date.parse(s.start))-start),b=Math.min(duration,(s.endMs??Date.parse(s.end))-start);if(b<=a)continue;const first=Math.floor(a/step),last=Math.min(maxBins-1,Math.ceil(b/step)-1);for(let i=first;i<=last;i++){const overlap=Math.max(0,Math.min(b,(i+1)*step)-Math.max(a,i*step))/60000;if(!overlap)continue;minutes[i]+=overlap;if(s.preliminary)preliminary[i]+=overlap}}
 const result=[];for(let i=0;i<maxBins;i++){if(!minutes[i])continue;result.push({index:i,minutes:minutes[i],preliminaryMinutes:preliminary[i],left:i/maxBins*100,width:100/maxBins,coverage:Math.min(1,minutes[i]/(step/60000))})}bySize.set(maxBins,result);return result;
}

export function filterGanttLanes(model,{product,user,device}={}){
 if(!model||!Array.isArray(model.lanes)||!model.index)throw Error("Invalid Gantt model");
 const scope={product,user,device},sets=[];
 for(const [field,value] of Object.entries(scope)){
  const values=dimensionValues(value);if(!values.length)continue;
  const map=model.index[field],keys=new Set();
  if(field==="device"&&values.some(v=>v.startsWith("@contains:"))){const match=dimensionPredicate(value,true);for(const [name,items] of map)if(match(name))for(const key of items)keys.add(key)}
  else for(const v of values)for(const key of map.get(v)??[])keys.add(key);
  if(!keys.size)return [];
  sets.push(keys);
 }
 if(!sets.length)return model.lanes;
 sets.sort((a,b)=>a.size-b.size);const result=[];
 for(const key of sets[0]){let matches=true;for(let i=1;i<sets.length;i++){if(!sets[i].has(key)){matches=false;break}}if(matches)result.push(key)}
 return result.sort((a,b)=>a.localeCompare(b)).map(k=>model.laneByKey.get(k));
}

// Packed input stays resident as numeric columns; only output intervals are materialized.
export function preparePackedGantt(p,from,to=from,onProgress,kind="range"){
 const iterator=iteratePackedGantt(p,from,to,kind);
 let finalizing=false;for(;;){const step=iterator.next();if(step.done)return step.value;if(step.value.phase==="finalize"){if(finalizing)continue;finalizing=true}onProgress?.(step.value)}
}
export function* iteratePackedGantt(p,from,to=from,kind="range"){
 const start=Date.parse(from+"T00:00:00Z"),end=Date.parse(to+"T00:00:00Z")+DAY;
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||new Date(start).toISOString().slice(0,10)!==from||new Date(end-DAY).toISOString().slice(0,10)!==to||!["day","range"].includes(kind)||(kind==="day"&&from!==to))throw Error("Invalid Gantt range");
 if(!p||!Array.isArray(p.identities)||!(p.starts instanceof Float64Array)||!(p.ends instanceof Float64Array)||!(p.identityIndex instanceof Uint32Array)||!(p.flags instanceof Uint8Array))throw Error("Invalid packed Gantt dataset");
 const n=p.starts.length;if(p.ends.length!==n||p.identityIndex.length!==n||p.flags.length!==n)throw Error("Inconsistent packed Gantt dataset");
 const identities=new Map(),lanes=new Map(),isoCache=new Map();let intervals=0;
 const iso=ms=>{if(isoCache.has(ms))return isoCache.get(ms);const v=new Date(ms).toISOString();if(isoCache.size<16384)isoCache.set(ms,v);return v};
 for(let i=0;i<n;i++){
  const a=p.starts[i],b=p.ends[i],idx=p.identityIndex[i],flag=p.flags[i];
  if(idx>=p.identities.length||typeof p.identities[idx]!=="string"||!Number.isFinite(a)||!Number.isFinite(b)||a%POLL_STEP||b%POLL_STEP||b<=a||flag>1)throw Error("Invalid packed Gantt record");
  let identity=identities.get(idx);if(!identity){const parts=JSON.parse(p.identities[idx]);if(!Array.isArray(parts)||parts.length!==3||!parts.every(x=>typeof x==="string"&&x.trim()))throw Error("Invalid estimated session");identity={parts,key:JSON.stringify(parts)};identities.set(idx,identity)}
  if(a<end&&b>start){const {parts:[product,user,device],key}=identity,lo=Math.max(a,start),hi=Math.min(b,end);if(!lanes.has(key))lanes.set(key,{key,product,user,device,intervals:[]});lanes.get(key).intervals.push({start:iso(lo),end:iso(hi),startMs:lo,endMs:hi,left:(lo-start)/(end-start)*100,width:(hi-lo)/(end-start)*100,minutes:(hi-lo)/60000,preliminary:!!flag,clippedStart:a<start,clippedEnd:b>end});intervals++}
  if((i+1)%10000===0)yield {phase:"scan",processed:i+1,total:n};
 }
 yield {phase:"finalize",processed:n,total:n};
 const sorted=[...lanes.values()].sort((a,b)=>a.key.localeCompare(b.key));
 const index={product:new Map(),user:new Map(),device:new Map()},laneByKey=new Map();
 let finalized=0,work=0;
 for(const lane of sorted){if(lane.intervals.some((v,i,arr)=>i>0&&v.start<arr[i-1].start))lane.intervals.sort((a,b)=>a.start.localeCompare(b.start));for(let i=1;i<lane.intervals.length;i++){if(lane.intervals[i].start<lane.intervals[i-1].end)throw Error("Overlapping estimates for same identity");if(++work>=10000){work=0;yield {phase:"finalize",processed:n,total:n}}}if(kind==="range")laneByKey.set(lane.key,lane);if(kind==="range")for(const field of ["product","user","device"]){const v=lane[field];if(!index[field].has(v))index[field].set(v,[]);index[field].get(v).push(lane.key)}if(++finalized%1000===0)yield {phase:"finalize",processed:n,total:n}}
 return kind==="day"?{date:from,lanes:sorted,intervals}:{startDate:from,endDate:to,days:(end-start)/DAY,lanes:sorted,intervals,index,laneByKey};
}
