// Derived fixture session timeline: no inferred vendor sessions or entitlement.
import {POLL_STEP} from "./poll-usage.mjs";
const DAY=24*60*60*1000;
export function prepareGanttDay(sessions,date){
 const start=Date.parse(date+"T00:00:00Z"),end=start+DAY;
 if(!Array.isArray(sessions)||typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==date)throw Error("Invalid Gantt window");
 const lanes=new Map();let intervals=0;
 for(const s of sessions){
  const a=Date.parse(s.start),b=Date.parse(s.end),identity=JSON.parse(s.identity);
  if(!Array.isArray(identity)||identity.length!==3||!identity.every(x=>typeof x==="string"&&x.trim())||!Number.isFinite(a)||!Number.isFinite(b)||a%POLL_STEP||b%POLL_STEP||b<=a||s.minutes!==(b-a)/60000||typeof s.preliminary!=="boolean")throw Error("Invalid estimated session");
  if(a>=end||b<=start)continue;
  const [product,user,device]=identity,key=JSON.stringify(identity),lo=Math.max(a,start),hi=Math.min(b,end);
  if(!lanes.has(key))lanes.set(key,{key,product,user,device,intervals:[]});
  lanes.get(key).intervals.push({start:new Date(lo).toISOString(),end:new Date(hi).toISOString(),left:(lo-start)/DAY*100,width:(hi-lo)/DAY*100,minutes:(hi-lo)/60000,preliminary:s.preliminary,clippedStart:a<start,clippedEnd:b>end});intervals++;
 }
 const sorted=[...lanes.values()].sort((a,b)=>a.key.localeCompare(b.key));
 for(const lane of sorted){lane.intervals.sort((a,b)=>a.start.localeCompare(b.start));for(let i=1;i<lane.intervals.length;i++)if(lane.intervals[i].start<lane.intervals[i-1].end)throw Error("Overlapping estimates for same identity")}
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
 let minutes=0,preliminaryMinutes=0,intervals=0,identities=0;
 for(const lane of model.lanes){let active=false;for(const s of lane.intervals){const overlap=Math.max(0,Math.min(hi,Date.parse(s.end))-Math.max(lo,Date.parse(s.start)))/60000;if(!overlap)continue;active=true;intervals++;minutes+=overlap;if(s.preliminary)preliminaryMinutes+=overlap}if(active)identities++}
 return {from,to,minutes,preliminaryMinutes,intervals,identities};
}
