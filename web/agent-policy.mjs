// Local proposal only. Never call agent API, SQL, or a device; not a deployable TOML contract.
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const time=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const exe=v=>typeof v==="string"&&/^[a-z0-9][a-z0-9_. -]{0,78}\.exe$/i.test(v);
export function defaultAgentProposal(source){if(source?.data_mode!=="fixture")throw Error("Fixture only");return {schema:1,kind:"dashspec-agent-proposal",schedule:{start:"08:00",end:"18:00",timeZone:"UTC",pollSeconds:300,align:"utc"},refresh:{policySeconds:300,whitelistSeconds:300},localStore:{retentionDays:14},sync:{enabled:true,intervalSeconds:3600,maxEventsPerBatch:500},programs:source.products.map(p=>({id:p.productId,enabled:false,executable:source.rules.find(r=>r.product===p.product)?.value??""}))}}
export function validateAgentProposal(p,source){
 const d=defaultAgentProposal(source);if(!exact(p,Object.keys(d))||p.schema!==1||p.kind!==d.kind||!exact(p.schedule,Object.keys(d.schedule))||!time(p.schedule.start)||!time(p.schedule.end)||p.schedule.start>=p.schedule.end||p.schedule.pollSeconds!==300||p.schedule.align!=="utc"||typeof p.schedule.timeZone!=="string"||p.schedule.timeZone.length>80)throw Error("Invalid schedule; 5-minute UTC alignment fixed");
 try{new Intl.DateTimeFormat("en",{timeZone:p.schedule.timeZone})}catch{throw Error("Invalid time zone")}
 if(!exact(p.refresh,Object.keys(d.refresh))||!integer(p.refresh.policySeconds,60,86400)||!integer(p.refresh.whitelistSeconds,60,86400)||!exact(p.localStore,["retentionDays"])||!integer(p.localStore.retentionDays,1,3650)||!exact(p.sync,Object.keys(d.sync))||typeof p.sync.enabled!=="boolean"||!integer(p.sync.intervalSeconds,60,86400)||!integer(p.sync.maxEventsPerBatch,1,100000))throw Error("Invalid proposal interval or limit");
 if(!Array.isArray(p.programs)||p.programs.length!==d.programs.length||new Set(p.programs.map(x=>x?.id)).size!==p.programs.length)throw Error("Invalid software whitelist");
 const enabled=new Set();for(const r of p.programs){if(!exact(r,["id","enabled","executable"])||!d.programs.some(x=>x.id===r.id)||typeof r.enabled!=="boolean"||!(r.executable===""||exe(r.executable))||(r.enabled&&!exe(r.executable)))throw Error("Invalid executable mapping");if(r.enabled){const key=r.executable.toLowerCase();if(enabled.has(key))throw Error("Duplicate enabled executable");enabled.add(key)}}
 return structuredClone(p);
}
export function decodeAgentProposal(raw,source){if(typeof raw!=="string"||raw.length>32768)throw Error("Proposal too large");return validateAgentProposal(JSON.parse(raw),source)}
