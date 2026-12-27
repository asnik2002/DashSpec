import {iteratePackedGantt} from "./poll-gantt.mjs";
import {appendPackedGantt} from "./poll-gantt-incremental.mjs";
let sessions=null,epoch=0;
const yieldTurn=()=>new Promise(resolve=>setTimeout(resolve,0));
self.onmessage=async ({data})=>{
 try{
  if(data.kind==="cancel"){epoch++;return;}
  const token=++epoch;
  if(data.kind==="init"){
   sessions=data.packed;
   if(!sessions||!Array.isArray(sessions.identities)||!(sessions.starts instanceof Float64Array)||!(sessions.ends instanceof Float64Array)||!(sessions.identityIndex instanceof Uint32Array)||!(sessions.flags instanceof Uint8Array))throw Error("Invalid packed Gantt dataset");
   const n=sessions.starts.length;if(sessions.ends.length!==n||sessions.identityIndex.length!==n||sessions.flags.length!==n)throw Error("Inconsistent packed Gantt dataset");
   self.postMessage({kind:"ready",count:sessions.starts.length});return;
  }
  if(data.kind==="append"){if(!sessions)throw Error("Gantt worker is not initialized");const result=appendPackedGantt(sessions,data.delta);sessions=result.packed;self.postMessage({kind:"updated",generation:result.generation,previousCount:result.previousCount,count:result.count,changedIdentities:result.changedIdentities});return;}
  const {id,kind,from,to}=data;if(!Number.isSafeInteger(id)||!sessions)throw Error("Gantt worker is not initialized");if(kind!=="day"&&kind!=="range")throw Error("Invalid Gantt worker request");
  const iterator=iteratePackedGantt(sessions,from,to,kind);
  for(;;){if(token!==epoch){iterator.return();return}const step=iterator.next();if(step.done){self.postMessage({id,model:step.value});return}self.postMessage({id,progress:step.value});await yieldTurn()}
 }catch(error){self.postMessage(data.kind==="init"?{kind:"init-error",error:String(error?.message??error)}:{id:data.id,error:String(error?.message??error)})}
};
