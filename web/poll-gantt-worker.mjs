import {prepareGanttDay,prepareGanttRange} from "./poll-gantt.mjs";
import {unpackGanttSessions} from "./poll-gantt-transfer.mjs";
let sessions=null;
self.onmessage=({data})=>{
 try{
  if(data.kind==="init"){
   sessions=unpackGanttSessions(data.packed);
   self.postMessage({kind:"ready",count:n});return;
  }
  const {id,kind,from,to}=data;if(!Number.isSafeInteger(id)||!sessions)throw Error("Gantt worker is not initialized");if(kind!=="day"&&kind!=="range")throw Error("Invalid Gantt worker request");
  const progress=value=>self.postMessage({id,progress:value});const model=kind==="day"?prepareGanttDay(sessions,from,progress):prepareGanttRange(sessions,from,to,progress);self.postMessage({id,model});
 }catch(error){self.postMessage(data.kind==="init"?{kind:"init-error",error:String(error?.message??error)}:{id:data.id,error:String(error?.message??error)})}
};
