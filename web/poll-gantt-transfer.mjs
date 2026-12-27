export function packGanttSessions(rows){
 if(!Array.isArray(rows))throw Error("Gantt sessions must be an array");
 const identities=[],lookup=new Map(),n=rows.length,starts=new Float64Array(n),ends=new Float64Array(n),identityIndex=new Uint32Array(n),flags=new Uint8Array(n);
 for(let i=0;i<n;i++){const item=rows[i],identity=item?.identity;if(typeof identity!=="string"||identity.length>4096)throw Error("Invalid session identity");let index=lookup.get(identity);if(index===undefined){index=identities.length;lookup.set(identity,index);identities.push(identity)}const a=Date.parse(item.start),b=Date.parse(item.end);if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a||!Number.isFinite(item.minutes)||item.minutes!==(b-a)/60000||typeof item.preliminary!=="boolean")throw Error("Invalid session for transfer");starts[i]=a;ends[i]=b;identityIndex[i]=index;flags[i]=item.preliminary?1:0}
 return {packed:{identities,starts,ends,identityIndex,flags},transfer:[starts.buffer,ends.buffer,identityIndex.buffer,flags.buffer]};
}
export function unpackGanttSessions(p){
 if(!p||!Array.isArray(p.identities)||!(p.starts instanceof Float64Array)||!(p.ends instanceof Float64Array)||!(p.identityIndex instanceof Uint32Array)||!(p.flags instanceof Uint8Array))throw Error("Invalid packed Gantt dataset");
 const n=p.starts.length;if(p.ends.length!==n||p.identityIndex.length!==n||p.flags.length!==n)throw Error("Inconsistent packed Gantt dataset");
 const out=new Array(n);for(let i=0;i<n;i++){const identity=p.identities[p.identityIndex[i]],a=p.starts[i],b=p.ends[i],flag=p.flags[i];if(typeof identity!=="string"||!Number.isFinite(a)||!Number.isFinite(b)||b<=a||flag>1)throw Error("Invalid packed Gantt record");out[i]={identity,start:new Date(a).toISOString(),end:new Date(b).toISOString(),minutes:(b-a)/60000,preliminary:!!flag}}return out;
}
