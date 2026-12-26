// User-approved estimation rule, NOT a confirmed process interval or license duration.
// Endpoint T represents (T-5 minutes,T]; internally the equivalent [T-5m,T) slot.
export const POLL_STEP=300000;
const iso=t=>new Date(t).toISOString();
export const pollIdentity=r=>JSON.stringify([r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id]);
export function estimatePollUsage(rows){
  const slots=new Map(),users=new Set(),groups=new Map();
  for(const r of rows){
    if(r.source?.channel_id!=="POLL"||r.source.source_id!=="SRC-POLL"||r.authorization_context!=="fixture-only"||r.definition_version!=="fixture-poll-presence-v2")throw Error("Estimated usage requires five-field POLL presence fixture");
    const a=Date.parse(r.period.from),b=Date.parse(r.period.to);
    if(!Number.isFinite(a)||b-a!==POLL_STEP||b%POLL_STEP!==0)throw Error("Invalid POLL five-minute interval");
    if(![r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id].every(x=>typeof x==="string"&&x.length))throw Error("Invalid POLL scope");
    const identity=pollIdentity(r),key=JSON.stringify([identity,b]);
    if(slots.has(key))throw Error("Resolve duplicate POLL identity before estimation");
    slots.set(key,r.value);
    if(r.value===null||r.value===0)continue;
    if(r.value!==1)throw Error("POLL presence must be 1, 0 or unknown");
    if(!groups.has(identity))groups.set(identity,[]);
    groups.get(identity).push({a,b,preliminary:r.day_status==="provisional"});
    users.add(JSON.stringify([r.dimensions.user_id,b]));
  }
  const sessions=[];let deviceMinutes=0;
  for(const [identity,points] of groups){
    points.sort((a,b)=>a.b-b.b);let current=null;
    for(const p of points){
      deviceMinutes+=5;
      if(current&&current.end===p.a){current.end=p.b;current.minutes+=5;current.preliminary||=p.preliminary}
      else{current={identity,start:p.a,end:p.b,minutes:5,preliminary:p.preliminary};sessions.push(current)}
    }
  }
  return {deviceMinutes:groups.size?deviceMinutes:null,userMinutes:groups.size?users.size*5:null,sessionCount:groups.size?sessions.length:null,
    sessions:sessions.map(s=>({...s,start:iso(s.start),end:iso(s.end)}))};
}
