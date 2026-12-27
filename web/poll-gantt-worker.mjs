import {prepareGanttDay,prepareGanttRange} from "./poll-gantt.mjs";
let sessions=null;
self.onmessage=({data})=>{
 try{
  if(data.kind==="init"){
   const p=data.packed;if(!p||!Array.isArray(p.identities)||!(p.starts instanceof Float64Array)||!(p.ends instanceof Float64Array)||!(p.identityIndex instanceof Uint32Array)||!(p.flags instanceof Uint8Array))throw Error("Invalid packed Gantt dataset");
   const n=p.starts.length;if(p.ends.length!==n||p.identityIndex.length!==n||p.flags.length!==n||p.identityIndex.some(i=>i>=p.identities.length))throw Error("Inconsistent packed Gantt dataset");
   sessions=Array.from({length:n},(_,i)=>({identity:p.identities[p.identityIndex[i]],start:new Date(p.starts[i]).toISOString(),end:new Date(p.ends[i]).toISOString(),minutes:(p.ends[i]-p.starts[i])/60000,preliminary:!!(p.flags[i]&1)}));
   self.postMessage({kind:"ready",count:n});return;
  }
  const {id,kind,from,to}=data;if(!Number.isSafeInteger(id)||!sessions)throw Error("Gantt worker is not initialized");if(kind!=="day"&&kind!=="range")throw Error("Invalid Gantt worker request");
  const progress=value=>self.postMessage({id,progress:value});const model=kind==="day"?prepareGanttDay(sessions,from,progress):prepareGanttRange(sessions,from,to,progress);self.postMessage({id,model});
 }catch(error){self.postMessage(data.kind==="init"?{kind:"init-error",error:String(error?.message??error)}:{id:data.id,error:String(error?.message??error)})}
};
