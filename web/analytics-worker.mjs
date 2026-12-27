import {createReportFixture,buildReport,getAnalyticsDiagnostics} from "./report-model.mjs";
import {indexFixtureData} from "./model.mjs";
let data;
self.onmessage=({data:request})=>{
 const {id,filters,view}=request;
 try{data??=indexFixtureData(createReportFixture());const report=buildReport(data,filters,view);self.postMessage({id,report,diagnostics:getAnalyticsDiagnostics(data)})}
 catch(error){self.postMessage({id,error:String(error?.message??error)})}
};
