export function appendPackedGantt(p,delta){
 const valid=x=>x&&Array.isArray(x.identities)&&x.starts instanceof Float64Array&&x.ends instanceof Float64Array&&x.identityIndex instanceof Uint32Array&&x.flags instanceof Uint8Array&&x.starts.length===x.ends.length&&x.starts.length===x.identityIndex.length&&x.starts.length===x.flags.length;
 if(!valid(p)||!valid(delta))throw Error("Invalid packed Gantt dataset");
 for(let i=0;i<p.starts.length;i++)if(p.identityIndex[i]>=p.identities.length||p.flags[i]>1||!Number.isFinite(p.starts[i])||!Number.isFinite(p.ends[i])||p.ends[i]<=p.starts[i]||p.starts[i]%300000||p.ends[i]%300000)throw Error("Invalid existing record");
 const identities=p.identities.slice(),lookup=new Map(identities.map((v,i)=>[v,i]));
 for(let i=0;i<delta.identities.length;i++)if(typeof delta.identities[i]!=="string"||delta.identities[i].length>4096)throw Error("Invalid delta identity");
 const remap=new Uint32Array(delta.identities.length);
 for(let i=0;i<delta.identities.length;i++){let idx=lookup.get(delta.identities[i]);if(idx===undefined){idx=identities.length;lookup.set(delta.identities[i],idx);identities.push(delta.identities[i])}remap[i]=idx}
 const oldN=p.starts.length,addN=delta.starts.length,n=oldN+addN;
 const starts=new Float64Array(n),ends=new Float64Array(n),identityIndex=new Uint32Array(n),flags=new Uint8Array(n);
 starts.set(p.starts);ends.set(p.ends);identityIndex.set(p.identityIndex);flags.set(p.flags);
 const changed=new Set();let minStart=Infinity,maxEnd=-Infinity;
 for(let i=0;i<addN;i++){const a=delta.starts[i],b=delta.ends[i],idx=delta.identityIndex[i],flag=delta.flags[i];if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a||a%300000||b%300000||idx>=remap.length||flag>1)throw Error("Invalid delta record");const mapped=remap[idx];starts[oldN+i]=a;ends[oldN+i]=b;identityIndex[oldN+i]=mapped;flags[oldN+i]=flag;changed.add(identities[mapped]);minStart=Math.min(minStart,a);maxEnd=Math.max(maxEnd,b)}
 const generation=(p.generation??0)+1;return {packed:{identities,starts,ends,identityIndex,flags,generation},changedIdentities:[...changed],changedWindow:addN?{from:new Date(minStart).toISOString().slice(0,10),to:new Date(maxEnd-1).toISOString().slice(0,10)}:null,previousCount:oldN,count:n,generation};
}
