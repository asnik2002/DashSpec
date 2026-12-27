import {utilitySummary} from "./source-data.mjs";
self.onmessage=({data})=>{try{self.postMessage({summary:utilitySummary(data.rows)})}catch(error){self.postMessage({error:String(error?.message??error)})}};
