import {createSourceFixture} from "./source-data.mjs";
import {buildOverview} from "./overview-model.mjs";
let fixture;
self.onmessage=({data:scope})=>{
 const start=performance.now();
 try{const summary=buildOverview(fixture??=createSourceFixture(),scope);postMessage({...summary,elapsedMs:performance.now()-start,requestId:scope.requestId})}
 catch{postMessage({requestId:scope?.requestId,error:"Invalid or unavailable fixture summary"})}
};
