// Independent report jobs; bounded worker pool, cancellation terminates active jobs.
export function createAnalyticsPool({size=2,makeWorker=()=>new Worker(new URL("./analytics-worker.mjs",import.meta.url),{type:"module"})}={}){
 if(!Number.isInteger(size)||size<1||size>4)throw Error("Invalid worker pool size");
 const slots=[],queue=[];let sequence=0,closed=false;
 function finish(slot,error,value){const job=slot.job;slot.job=null;if(job){error?job.reject(error):job.resolve(value)}pump()}
 function pump(){if(closed)return;while(queue.length){let slot=slots.find(s=>!s.job);if(!slot){if(slots.length>=size)return;try{slot={worker:makeWorker(),job:null};slots.push(slot);slot.worker.onmessage=({data})=>{if(slot.job?.id!==data.id)return;finish(slot,data.error?Error(data.error):null,data)};const fail=()=>{const index=slots.indexOf(slot);if(index<0)return;slot.worker.terminate();slots.splice(index,1);finish(slot,Error("Analytics worker failed"))};slot.worker.onerror=fail;slot.worker.onmessageerror=fail}catch(e){queue.shift().reject(e);continue}}
 const job=queue.shift();slot.job=job;try{slot.worker.postMessage({id:job.id,filters:job.filters,view:job.view})}catch(e){finish(slot,e)}
 }}
 function cancel(){for(const job of queue.splice(0))job.reject(Error("Analytics cancelled"));for(const slot of slots.splice(0)){slot.worker.terminate();slot.job?.reject(Error("Analytics cancelled"));slot.job=null}}
 return {run(filters,view){if(closed)return Promise.reject(Error("Analytics pool closed"));if(queue.length>=32)return Promise.reject(Error("Analytics queue full"));return new Promise((resolve,reject)=>{queue.push({id:++sequence,filters:{...filters},view,resolve,reject});pump()})},cancel,close(){closed=true;cancel()},stats(){return {active:slots.filter(s=>s.job).length,queued:queue.length,workers:slots.length}}};
}
