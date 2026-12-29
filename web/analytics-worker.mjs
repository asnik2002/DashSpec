import {buildComparison} from "./compare-report.mjs";
import {createReportFixture,buildReport,getAnalyticsDiagnostics} from "./report-model.mjs";
import {indexFixtureData} from "./model.mjs";
let data;
self.onmessage=({data:request})=>{
 const {id,filters,view,options}=request;
 const progress=(phase,processed,total)=>self.postMessage({id,progress:{phase,processed,total}});
 try{
  if(!data){progress("worker-fixture");data=indexFixtureData(createReportFixture())}
  if(view==="compare"){const report=buildComparison(data,filters,options.other,options.queries,options.words,progress);self.postMessage({id,report});return}
  const report=buildReport(data,filters,view,progress);self.postMessage({id,report,diagnostics:getAnalyticsDiagnostics(data)})
 }
 catch(error){self.postMessage({id,error:String(error?.message??error)})}
};
