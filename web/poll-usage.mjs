// User-approved estimation rule, NOT a confirmed process interval or license duration.
// Endpoint T represents (T-5 minutes,T]; internally the equivalent [T-5m,T) slot.
export const POLL_STEP=300000;
const iso=t=>new Date(t).toISOString();
export const pollIdentity=r=>JSON.stringify([r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id]);
export function estimatePollUsage(rows){
  const slots=new Map(),users=new Set(),groups=new Map();let known=0;
  for(const r of rows){
    if(r.source?.channel_id!=="POLL"||r.source.source_id!=="SRC-POLL"||r.authorization_context!=="fixture-only"||r.definition_version!=="fixture-poll-presence-v2")throw Error("Estimated usage requires five-field POLL presence fixture");
    const a=Date.parse(r.period.from),b=Date.parse(r.period.to);
    if(!Number.isFinite(a)||b-a!==POLL_STEP||b%POLL_STEP!==0)throw Error("Invalid POLL five-minute interval");
    if(![r.dimensions.product_id,r.dimensions.user_id,r.dimensions.device_id].every(x=>typeof x==="string"&&x.trim().length))throw Error("Invalid POLL scope");
    const identity=pollIdentity(r),key=JSON.stringify([identity,b]);
    if(slots.has(key))throw Error("Resolve duplicate POLL identity before estimation");
    slots.set(key,r.value);
    if(!["closed","corrected","provisional"].includes(r.day_status))throw Error("Invalid POLL maturity");
    if(r.value===null)continue;
    if(![0,1].includes(r.value))throw Error("POLL presence must be 1, 0 or unknown");
    if(!["confirmed","provisional"].includes(r.quality)||!Number.isFinite(r.coverage)||r.coverage<=0||r.coverage>1)throw Error("Invalid POLL evidence");
    known++;if(r.value===0)continue;
    if(!groups.has(identity))groups.set(identity,[]);
    groups.get(identity).push({a,b,preliminary:r.day_status==="provisional"});
    users.add(JSON.stringify([r.dimensions.user_id,b]));
  }
  const sessions=[];let deviceMinutes=0;
  for(const [identity,points] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
    points.sort((a,b)=>a.b-b.b);let current=null;
    for(const p of points){
      deviceMinutes+=5;
      if(current&&current.end===p.a){current.end=p.b;current.minutes+=5;current.preliminary||=p.preliminary}
      else{current={identity,start:p.a,end:p.b,minutes:5,preliminary:p.preliminary};sessions.push(current)}
    }
  }
  return {deviceMinutes:known?deviceMinutes:null,userMinutes:known?users.size*5:null,sessionCount:known?sessions.length:null,
    sessions:sessions.map(s=>({...s,start:iso(s.start),end:iso(s.end)}))};
}
