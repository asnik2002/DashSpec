import {dimensionPredicate,validDimension} from "./dimension-filters.mjs";
// Local fixture-only portfolio summary. Counts describe observations, never license capacity.
const day=t=>t.slice(0,10);
const validDay=t=>typeof t==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(t)&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString().slice(0,10)===t;
export function calendarMonthRange(now=new Date(),months=1){
 if(!(now instanceof Date)||!Number.isFinite(now.getTime())||!Number.isInteger(months)||months<1||months>12)throw Error("Invalid date");
 const end=now.toISOString().slice(0,10),start=new Date(now);
 start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-months);
 const last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
 start.setUTCDate(Math.min(now.getUTCDate(),last));
 return {from:start.toISOString().slice(0,10),to:end};
}
export const threeMonthRange=(now=new Date())=>calendarMonthRange(now,3);
export function recentDaysRange(now=new Date(),days=30){if(!(now instanceof Date)||!Number.isFinite(now.getTime())||!Number.isInteger(days)||days<1||days>366)throw Error("Invalid date range");const start=new Date(now);start.setUTCDate(start.getUTCDate()-days+1);return {from:start.toISOString().slice(0,10),to:now.toISOString().slice(0,10)}}
export function buildOverview(source,scope){
 if(source?.data_mode!=="fixture"||!Array.isArray(source.products)||!Array.isArray(source.processes)||!Array.isArray(source.utilities))throw Error("Fixture source required");
 if(!scope||!validDay(scope.from)||!validDay(scope.to)||scope.from>scope.to||["product","user","device"].some(k=>!validDimension(scope[k])))throw Error("Invalid overview scope");
 const {from,to}=scope;
 const predicates=["product","user","device"].map(k=>[k,dimensionPredicate(scope[k],k==="device")]);
 const matches=(r,date)=>date>=from&&date<=to&&predicates.every(([k,match])=>match(r[k]));
 const all=[new Set(source.products.map(r=>r.product)),new Set(),new Set(),new Set()],options=[new Set(),new Set(),new Set()],active=[new Set(),new Set(),new Set(),new Set()],rank=[new Map(),new Map(),new Map(),new Map()],slots=new Map(),calls=new Map();
 const add=(m,k,n=1)=>m.set(k,(m.get(k)??0)+n);
 let provisional=0,selected=0;
 const asOf="2026-12-26";
 for(const r of source.processes){
  const keys=[r.product,r.user,r.device];keys.forEach((k,i)=>{all[i].add(k);options[i].add(k)});
  const start=new Date(Date.parse(r.time)-300000).toISOString(),date=day(start);
  if(!matches(r,date))continue;
  let sets=slots.get(start);if(!sets){sets=[new Set(),new Set(),new Set()];slots.set(start,sets)}
  const identity=JSON.stringify(keys);if(sets[0].has(identity))throw Error("Duplicate fixture process observation");
  selected++;if(date===asOf)provisional++;
  keys.forEach((k,i)=>active[i].add(k));sets[0].add(identity);sets[1].add(r.user);sets[2].add(r.device);add(rank[0],r.product);
 }
 const peaks=[0,0,0,0];for(const sets of slots.values()){for(let i=0;i<3;i++)peaks[i]=Math.max(peaks[i],sets[i].size);for(const u of sets[1])add(rank[1],u);for(const d of sets[2])add(rank[2],d)}
 let utilitySelected=0,utilityProvisional=0;
 for(const r of source.utilities){all[3].add(r.utility);[r.product,r.user,r.device].forEach((k,i)=>options[i].add(k));const date=day(r.time);if(!matches(r,date))continue;utilitySelected++;if(date===asOf)utilityProvisional++;active[3].add(r.utility);add(rank[3],r.utility);add(calls,date)}
 for(const n of calls.values())peaks[3]=Math.max(peaks[3],n);
 return {records:[source.processes.length,source.utilities.length],totals:all.map(x=>x.size),active:active.map(x=>x.size),options:options.map(x=>[...x].sort()),top:rank.map((m,i)=>[...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5).map(([k,n])=>[k,i===3?n:n/12])),peaks:peaks.map((n,i)=>(i===3?utilitySelected:selected)?n:null),selected:[selected,utilitySelected],provisional:[provisional,utilityProvisional],from,end:to};
}
