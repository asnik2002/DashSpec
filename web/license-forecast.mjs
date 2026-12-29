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
  const seenDays=new Set(),days=[];
  for(const row of g.dailyPeaks){
   const time=dateValue(row?.date);
   if(!Number.isSafeInteger(row.peak)||row.peak<0||typeof row.provisional!=="boolean"||seenDays.has(time))throw Error("Invalid or duplicate daily peak");
   seenDays.add(time);
   if(time>=startTime&&time<=endTime)days.push({peak:row.peak,provisional:row.provisional,time,date:row.date});
  }
  byName.set(g.name,days);
 }
 const seen=new Set();
 return source.products.map(p=>{
  if(typeof p?.product!=="string"||!p.product.trim()||seen.has(p.product))throw Error("Invalid or duplicate catalog product");
  seen.add(p.product);
  const synthetic=p.status==="fixture-synthetic-entitlement";
  const purchased=Number.isSafeInteger(p.purchased)&&p.purchased>=0?p.purchased:null;
  const peaks=[];
  let annualMax=null,provisionalPeak=null,observedDays=0,provisionalDays=0,activeDays=0,saturated=0;
  let earlyCount=0,recentCount=0,earlyAverage=0,recentAverage=0,average=0,first=Infinity,last=-Infinity;
  for(const row of byName.get(p.product)??[]){
   const {time,peak,provisional}=row;
   if(provisional){provisionalDays++;provisionalPeak=Math.max(provisionalPeak??0,peak);continue}
   observedDays++;peaks.push(peak);annualMax=Math.max(annualMax??0,peak);average+=(peak-average)/observedDays;
   if(time<splitTime){earlyCount++;earlyAverage+=(peak-earlyAverage)/earlyCount}
   else{recentCount++;recentAverage+=(peak-recentAverage)/recentCount}
   if(purchased>0&&peak>=purchased)saturated++;
   if(peak>0){activeDays++;first=Math.min(first,time);last=Math.max(last,time)}
  }
  const earlyMean=earlyCount?earlyAverage:null,recentMean=recentCount?recentAverage:null;
  // No extrapolation when one half is absent or growth from a zero baseline is undefined.
  const trend=earlyMean===null||recentMean===null?null:earlyMean===0?(recentMean===0?1:null):recentMean/earlyMean;
  const forecastTrend=trend===null?null:Math.min(2,Math.max(1,trend));
  const saturatedDays=purchased>0&&observedDays?saturated:null;
  const reserve=saturatedDays===null?null:saturatedDays>=fullDays?1.05:1;
  const estimate=annualMax===null||forecastTrend===null?null:Math.max(annualMax,Math.ceil(annualMax*forecastTrend*(reserve??1)));
  if(estimate!==null&&!Number.isSafeInteger(estimate))throw Error("Forecast outside safe integer range");
  const gap=value=>value===null||purchased===null?null:Math.max(0,value-purchased);
  // Support renewal: when annual peak is below half of bought seats, pay for
  // the actual peak plus a 5% safety margin; round upward to whole seats.
  const supportDue=purchased===null?null:annualMax!==null&&purchased>0&&annualMax*2<purchased?Math.ceil(annualMax*1.05):purchased;
  if(supportDue!==null&&!Number.isSafeInteger(supportDue))throw Error("Support renewal count outside safe integer range");
  const firstDate=activeDays?isoDay(first):null,lastDate=activeDays?isoDay(last):null;
  const spanDays=activeDays?Math.round((last-first)/DAY)+1:null;
  // One calendar month (not merely <30 days spanning adjacent months).
  const rentalRecommended=activeDays>0&&firstDate.slice(0,7)===lastDate.slice(0,7);
  peaks.sort((a,b)=>a-b);
  const p95=observedDays?peaks[Math.ceil(observedDays*.95)-1]:null,meanPeak=observedDays?average:null,coverage=observedDays/365,freeSeats=annualMax===null||purchased===null?null:Math.max(0,purchased-annualMax),idleDays=observedDays?observedDays-activeDays:null;
  const rentalConfidence=rentalRecommended?(observedDays===365?"complete":"limited"):"none";
  const recommendation=annualMax===null?"unknown":gap(annualMax)>0||gap(estimate)>0?"review-purchase":coverage<.9?"review-data":rentalRecommended?"review-rental":purchased>0&&annualMax*2<purchased?"review-optimization":"retain";
  return {p95,meanPeak,coverage,freeSeats,idleDays,rentalConfidence,recommendation,product:p.product,annualMax,provisionalPeak,forecast:estimate,purchased,supportDue,actualGap:gap(annualMax),forecastGap:gap(estimate),rentalRecommended,firstDate,lastDate,spanDays,activeDays,saturatedDays,observedDays,provisionalDays,earlyMean,recentMean,trend,forecastTrend,reserve,overCapacity:annualMax!==null&&purchased!==null&&annualMax>purchased,purchaseSource:synthetic?"synthetic":purchased===null?"unknown":"catalog",periodFrom:isoDay(startTime),periodTo:end,trendSplit:isoDay(splitTime)};
 });
}
