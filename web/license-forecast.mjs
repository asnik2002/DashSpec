// License demand projection from five-minute POLL presence observations.
// Planning estimate only; presence is not proof of a concurrent license checkout.
const DAY=86400000;
function dateValue(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("Invalid forecast date");
 const time=Date.parse(value+"T00:00:00Z");
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)throw Error("Invalid forecast date");
 return time;
}
const isoDay=time=>new Date(time).toISOString().slice(0,10);
function halfYearBefore(time){
 const end=new Date(time),split=new Date(time);
 split.setUTCDate(1);split.setUTCMonth(split.getUTCMonth()-6);
 const last=new Date(split);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
 split.setUTCDate(Math.min(end.getUTCDate(),last.getUTCDate()));return split.getTime();
}
export function licenseForecast(annualReport,source,end,fullDays=2){
 if(!annualReport||annualReport.poll!==true||!Array.isArray(annualReport.groups)||!Array.isArray(source?.products)||!Number.isInteger(fullDays)||fullDays<1||fullDays>30)throw Error("Invalid annual license forecast input");
 const endTime=dateValue(end),startTime=endTime-364*DAY,splitTime=halfYearBefore(endTime);
 const byName=new Map();
 for(const g of annualReport.groups){
  if(typeof g?.name!=="string"||!g.name.trim()||byName.has(g.name)||!Array.isArray(g.dailyPeaks))throw Error("Invalid or duplicate forecast group");
  const days=new Map();
  for(const row of g.dailyPeaks){
   const time=dateValue(row?.date);
   if(!Number.isSafeInteger(row.peak)||row.peak<0||typeof row.provisional!=="boolean"||days.has(time))throw Error("Invalid or duplicate daily peak");
   days.set(time,{...row,time});
  }
  byName.set(g.name,[...days.values()].filter(x=>x.time>=startTime&&x.time<=endTime));
 }
 const seen=new Set();
 return source.products.map(p=>{
  if(typeof p?.product!=="string"||!p.product.trim()||seen.has(p.product))throw Error("Invalid or duplicate catalog product");
  seen.add(p.product);
  const days=byName.get(p.product)??[],valid=days.filter(x=>!x.provisional),preliminary=days.filter(x=>x.provisional);
  const peak=xs=>xs.length?xs.reduce((max,x)=>Math.max(max,x.peak),0):null;
  const annualMax=peak(valid),provisionalPeak=peak(preliminary);
  const early=valid.filter(x=>x.time<splitTime),recent=valid.filter(x=>x.time>=splitTime),avg=xs=>xs.length?xs.reduce((mean,x,i)=>mean+(x.peak-mean)/(i+1),0):null,earlyMean=avg(early),recentMean=avg(recent);
  // No extrapolation when one half is absent or growth from a zero baseline is undefined.
  const trend=earlyMean===null||recentMean===null?null:earlyMean===0?(recentMean===0?1:null):recentMean/earlyMean;
  const forecastTrend=trend===null?null:Math.min(2,Math.max(1,trend));
  const synthetic=p.status==="fixture-synthetic-entitlement";
  const purchased=Number.isSafeInteger(p.purchased)&&p.purchased>=0?p.purchased:null;
  const saturatedDays=purchased>0&&valid.length?valid.filter(x=>x.peak>=purchased).length:null;
  const reserve=saturatedDays===null?null:saturatedDays>=fullDays?1.05:1;
  const estimate=annualMax===null||forecastTrend===null?null:Math.max(annualMax,Math.ceil(annualMax*forecastTrend*(reserve??1)));
  if(estimate!==null&&!Number.isSafeInteger(estimate))throw Error("Forecast outside safe integer range");
  const gap=value=>value===null||purchased===null?null:Math.max(0,value-purchased);
  // Support renewal: when annual peak is below half of bought seats, pay for
  // the actual peak plus a 5% safety margin; round upward to whole seats.
  const supportDue=purchased===null?null:annualMax!==null&&purchased>0&&annualMax*2<purchased?Math.ceil(annualMax*1.05):purchased;
  if(supportDue!==null&&!Number.isSafeInteger(supportDue))throw Error("Support renewal count outside safe integer range");
  const active=valid.filter(x=>x.peak>0);
  const firstDate=active.length?isoDay(Math.min(...active.map(x=>x.time))):null;
  const lastDate=active.length?isoDay(Math.max(...active.map(x=>x.time))):null;
  const spanDays=active.length?Math.round((dateValue(lastDate)-dateValue(firstDate))/DAY)+1:null;
  // One calendar month (not merely <30 days spanning adjacent months).
  const rentalRecommended=active.length>0&&new Set(active.map(x=>x.date.slice(0,7))).size===1;
  const sorted=valid.map(x=>x.peak).sort((a,b)=>a-b),p95=sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null,meanPeak=avg(valid),coverage=valid.length/365,freeSeats=annualMax===null||purchased===null?null:Math.max(0,purchased-annualMax),idleDays=valid.length?valid.length-active.length:null;
  const rentalConfidence=rentalRecommended?(valid.length===365?"complete":"limited"):"none";
  const recommendation=annualMax===null?"unknown":gap(annualMax)>0||gap(estimate)>0?"review-purchase":coverage<.9?"review-data":rentalRecommended?"review-rental":purchased>0&&annualMax*2<purchased?"review-optimization":"retain";
  return {p95,meanPeak,coverage,freeSeats,idleDays,rentalConfidence,recommendation,product:p.product,annualMax,provisionalPeak,forecast:estimate,purchased,supportDue,actualGap:gap(annualMax),forecastGap:gap(estimate),rentalRecommended,firstDate,lastDate,spanDays,activeDays:active.length,saturatedDays,observedDays:valid.length,provisionalDays:preliminary.length,earlyMean,recentMean,trend,forecastTrend,reserve,overCapacity:annualMax!==null&&purchased!==null&&annualMax>purchased,purchaseSource:synthetic?"synthetic":purchased===null?"unknown":"catalog",periodFrom:isoDay(startTime),periodTo:end,trendSplit:isoDay(splitTime)};
 });
}
