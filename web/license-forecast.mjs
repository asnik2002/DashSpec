// License demand projection from five-minute POLL presence observations.
// This is a planning estimate, not proof of a concurrent license checkout.
export function licenseForecast(annualReport,source,end,fullDays=2){
 if(!annualReport||annualReport.poll!==true||!Array.isArray(annualReport.groups)||!Array.isArray(source?.products)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||!Number.isInteger(fullDays)||fullDays<1||fullDays>30)throw Error("Invalid annual license forecast input");
 const endTime=Date.parse(end+"T00:00:00Z"),split=new Date(endTime);split.setUTCMonth(split.getUTCMonth()-6);const splitDay=split.toISOString().slice(0,10),byName=new Map(annualReport.groups.map(g=>[g.name,g]));
 return source.products.map(p=>{
  const group=byName.get(p.product),days=group?.dailyPeaks??[],valid=days.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Number.isSafeInteger(x.peak)&&x.peak>=0&&x.date<=end);
  const annualMax=valid.length?Math.max(...valid.map(x=>x.peak)):null,early=valid.filter(x=>x.date<splitDay),recent=valid.filter(x=>x.date>=splitDay),avg=x=>x.length?x.reduce((sum,v)=>sum+v.peak,0)/x.length:null,earlyMean=avg(early),recentMean=avg(recent);
  const trend=earlyMean>0&&recentMean!==null?Math.min(2,Math.max(1,recentMean/earlyMean)):1;
  const purchased=p.status!=="fixture-synthetic-entitlement"&&Number.isSafeInteger(p.purchased)&&p.purchased>=0?p.purchased:null;
  const saturatedDays=purchased>0?valid.filter(x=>x.peak>=purchased).length:0;
  const reserve=saturatedDays>=fullDays?1.05:1;
  const forecast=annualMax===null?null:Math.max(annualMax,Math.ceil(annualMax*trend*reserve));
  const gap=value=>value===null||purchased===null?null:Math.max(0,value-purchased);
  return {product:p.product,annualMax,forecast,purchased,supportDue:p.supportDue??null,actualGap:gap(annualMax),forecastGap:gap(forecast),saturatedDays,observedDays:valid.length,earlyMean,recentMean,trend,reserve,purchaseSource:p.status==="fixture-synthetic-entitlement"?"synthetic":"catalog"};
 });
}
