import {createSourceFixture} from "./source-data.mjs";
const started=performance.now();const s=createSourceFixture(),end=s.processes.reduce((a,r)=>r.time>a?r.time:a,""),cut=new Date(end);cut.setUTCDate(cut.getUTCDate()-89);const from=cut.toISOString().slice(0,10);
const all=[new Set(),new Set(),new Set(),new Set()],active=[new Set(),new Set(),new Set(),new Set()],rank=[new Map(),new Map(),new Map(),new Map()],slots=new Map(),calls=new Map();
const add=(m,k,n=1)=>m.set(k,(m.get(k)??0)+n);
for(const r of s.products)all[0].add(r.product);
for(const r of s.processes){const keys=[r.product,r.user,r.device];keys.forEach((k,i)=>all[i].add(k));if(r.time.slice(0,10)>=from)keys.forEach((k,i)=>active[i].add(k));let sets=slots.get(r.time);if(!sets){sets=[new Set(),new Set(),new Set()];slots.set(r.time,sets)}sets[0].add(JSON.stringify(keys));sets[1].add(r.user);sets[2].add(r.device);add(rank[0],r.product,5/60)}
const peaks=[0,0,0,0];for(const sets of slots.values()){for(let i=0;i<3;i++)peaks[i]=Math.max(peaks[i],sets[i].size);for(const u of sets[1])add(rank[1],u,5/60);for(const d of sets[2])add(rank[2],d,5/60)}
for(const r of s.utilities){all[3].add(r.utility);if(r.time.slice(0,10)>=from)active[3].add(r.utility);add(rank[3],r.utility);add(calls,r.time.slice(0,10))}
for(const n of calls.values())peaks[3]=Math.max(peaks[3],n);
postMessage({elapsedMs:performance.now()-started,records:[s.processes.length,s.utilities.length],totals:all.map(x=>x.size),active:active.map(x=>x.size),top:rank.map(m=>[...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5)),peaks,from,end:end.slice(0,10)});
