import {prepareGanttDay,prepareGanttRange} from "./poll-gantt.mjs";
let sessions=null;
self.onmessage=({data})=>{
 try{
  if(data.kind==="init"){if(!Array.isArray(data.sessions))throw Error("Invalid Gantt worker dataset");sessions=data.sessions;self.postMessage({kind:"ready",count:sessions.length});return}
  const {id,kind,from,to}=data;
  if(!Number.isSafeInteger(id)||!sessions)throw Error("Gantt worker is not initialized");
  if(kind!=="day"&&kind!=="range")throw Error("Invalid Gantt worker request");
  const progress=value=>self.postMessage({id,progress:value});
  const model=kind==="day"?prepareGanttDay(sessions,from,progress):prepareGanttRange(sessions,from,to,progress);
  self.postMessage({id,model});
 }catch(error){self.postMessage({id:data.id,error:String(error?.message??error)})}
};
