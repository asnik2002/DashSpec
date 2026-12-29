// Yield between bounded batches of pure work. No synthetic percent; caller
// reports actual phase/records. Browser tasks (rather than microtasks) permit input/paint.
export function drainSteps(iterator){
 for(;;){const step=iterator.next();if(step.done)return step.value}
}
export async function runSteps(iterator,{budgetMs=8,clock=()=>performance.now(),pause=()=>new Promise(resolve=>setTimeout(resolve,0)),onProgress=()=>{}}={}){
 let started=clock(),count=0,lastPhase=null;
 for(;;){
  const step=iterator.next();
  if(step.done)return step.value;
  count++;
  if(step.value&&step.value!==lastPhase){lastPhase=step.value;onProgress({phase:lastPhase,processed:count})}
  if(count%128===0&&clock()-started>=budgetMs){onProgress({phase:lastPhase,processed:count});await pause();started=clock()}
 }
}
