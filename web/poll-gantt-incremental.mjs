export function appendPackedGantt(p,delta){
 const valid=x=>x&&Array.isArray(x.identities)&&x.starts instanceof Float64Array&&x.ends instanceof Float64Array&&x.identityIndex instanceof Uint32Array&&x.flags instanceof Uint8Array&&x.starts.length===x.ends.length&&x.starts.length===x.identityIndex.length&&x.starts.length===x.flags.length;
 if(!valid(p)||!valid(delta))throw Error("Invalid packed Gantt dataset");
 const previousGeneration=p.generation??0;
 if(!Number.isSafeInteger(previousGeneration)||previousGeneration<0||previousGeneration===Number.MAX_SAFE_INTEGER)throw Error("Invalid Gantt generation");
 const validIdentity=v=>typeof v==="string"&&v.length<=4096;
 for(const identities of [p.identities,delta.identities])for(const v of identities)if(!validIdentity(v))throw Error("Invalid Gantt identity");
 const validRecord=(x,i)=>x.identityIndex[i]<x.identities.length&&x.flags[i]<=1&&Number.isFinite(x.starts[i])&&Number.isFinite(x.ends[i])&&x.ends[i]>x.starts[i]&&x.starts[i]%300000===0&&x.ends[i]%300000===0;
 // Fail before allocating or copying the potentially very large output buffers.
 for(let i=0;i<delta.starts.length;i++)if(!validRecord(delta,i))throw Error("Invalid delta record");
 for(let i=0;i<p.starts.length;i++)if(!validRecord(p,i))throw Error("Invalid existing record");
 const identities=p.identities.slice(),lookup=new Map(identities.map((v,i)=>[v,i]));
 const remap=new Uint32Array(delta.identities.length);
 for(let i=0;i<delta.identities.length;i++){let idx=lookup.get(delta.identities[i]);if(idx===undefined){idx=identities.length;lookup.set(delta.identities[i],idx);identities.push(delta.identities[i])}remap[i]=idx}
 const oldN=p.starts.length,addN=delta.starts.length,n=oldN+addN;
 const starts=new Float64Array(n),ends=new Float64Array(n),identityIndex=new Uint32Array(n),flags=new Uint8Array(n);
 starts.set(p.starts);ends.set(p.ends);identityIndex.set(p.identityIndex);flags.set(p.flags);
 const changed=new Set();let minStart=Infinity,maxEnd=-Infinity;
 for(let i=0;i<addN;i++){const a=delta.starts[i],b=delta.ends[i],idx=delta.identityIndex[i],flag=delta.flags[i];const mapped=remap[idx];starts[oldN+i]=a;ends[oldN+i]=b;identityIndex[oldN+i]=mapped;flags[oldN+i]=flag;changed.add(identities[mapped]);minStart=Math.min(minStart,a);maxEnd=Math.max(maxEnd,b)}
 const generation=previousGeneration+1;return {packed:{identities,starts,ends,identityIndex,flags,generation},changedIdentities:[...changed],changedWindow:addN?{from:new Date(minStart).toISOString().slice(0,10),to:new Date(maxEnd-1).toISOString().slice(0,10)}:null,previousCount:oldN,count:n,generation};
}
