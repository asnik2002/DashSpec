import {prepareGanttDay,prepareGanttRange} from "./poll-gantt.mjs";
self.onmessage=({data})=>{
 const {id,kind,sessions,from,to}=data;
 try{
  if(kind!=="day"&&kind!=="range")throw Error("Invalid Gantt worker request");
  const model=kind==="day"?prepareGanttDay(sessions,from):prepareGanttRange(sessions,from,to);
  self.postMessage({id,model});
 }catch(error){self.postMessage({id,error:String(error?.message??error)})}
};
