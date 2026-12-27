import {summarizePackedUtilities} from "./utility-summary-transfer.mjs";
import {utilitySummary} from "./source-data.mjs";
self.onmessage=({data})=>{try{self.postMessage({summary:data.values?summarizePackedUtilities(data):utilitySummary(data.rows)})}catch(error){self.postMessage({error:String(error?.message??error)})}};
