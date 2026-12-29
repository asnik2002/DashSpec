// Exact bounded-state summary for normalized, chronologically sorted five-minute fixture input.
// No session details retained; use the existing estimator for drilldown. Not SQL migration.
import {POLL_STEP} from "./poll-usage.mjs";
export function aggregatePollStream(rows,{collectSessions=false}={}){
 const sessions=collectSessions?[]:null;
 let lastSlot=-Infinity,observations=0,known=0,positive=0,userSlots=0,sessionCount=0,provisional=0;
 const active=new Map(),current=new Map(),users=new Set(),seen=new Set();
 for(const r of rows){
  if(r?.source?.channel_id!=="POLL"||r.source.source_id!=="SRC-POLL"||r.authorization_context!=="fixture-only"||r.definition_version!=="fixture-poll-presence-v2")throw Error("POLL fixture required");
  const a=Date.parse(r.period.from),b=Date.parse(r.period.to),d=r.dimensions;
  if(!Number.isFinite(a)||b-a!==POLL_STEP||b%POLL_STEP||b<lastSlot||![d.product_id,d.user_id,d.device_id].every(x=>typeof x==="string"&&x.trim())||!["closed","corrected","provisional"].includes(r.day_status))throw Error("Invalid or unordered POLL record");
  if(b!==lastSlot){if(b-lastSlot===POLL_STEP){active.clear();for(const [k,v] of current)active.set(k,v)}else active.clear();current.clear();seen.clear();users.clear();lastSlot=b}
  const k=JSON.stringify([d.product_id,d.user_id,d.device_id]);if(seen.has(k))throw Error("Duplicate POLL record");seen.add(k);observations++;if(r.day_status==="provisional")provisional++;
  if(r.value===null)continue;
  if(![0,1].includes(r.value)||!["confirmed","provisional"].includes(r.quality)||!Number.isFinite(r.coverage)||r.coverage<=0||r.coverage>1)throw Error("Invalid POLL evidence");
  known++;if(r.value===0)continue;positive++;
  if(!active.has(k)){
   sessionCount++;
   if(sessions){const session={identity:k,start:a,end:b,minutes:5,preliminary:r.day_status==="provisional"};sessions.push(session);current.set(k,session)}else current.set(k,true);
  }else if(sessions){const session=active.get(k);session.end=b;session.minutes+=5;session.preliminary||=r.day_status==="provisional";current.set(k,session)}else current.set(k,true);
  if(!users.has(d.user_id)){users.add(d.user_id);userSlots++}
 }
 return {observations,known,positive,provisional,deviceMinutes:known?positive*5:null,userMinutes:known?userSlots*5:null,sessionCount:known?sessionCount:null,...(sessions?{sessions:sessions.sort((a,b)=>a.identity.localeCompare(b.identity)||a.start-b.start).map(s=>({...s,start:new Date(s.start).toISOString(),end:new Date(s.end).toISOString()}))}:{})};
}
