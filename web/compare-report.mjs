import {compare} from "./model.mjs";
import {matchesColumn} from "./ui-controls.mjs";
const fmt=v=>v==null?"—":String(v);
// Apply every column predicate to the whole comparison, not just the display page.
// Only the bounded display projection crosses the worker boundary.
export function buildComparison(data,scope,other,queries=[],words={},onProgress=()=>{}){
 onProgress("compare-pairs");
 const pairs=compare(data,scope,scope.channel,other),items=[];let count=0;
 const caption=v=>v?words[v]??v:"—";
 for(const [i,x] of pairs.entries()){
  if(i%8192===0)onProgress("compare-filter",i,pairs.length);
  const v=x.left??x.right;
  const values=[v.period.from.slice(0,10),v.dimensions.product_id,fmt(x.left?.value)+" "+(x.left?.unit??""),fmt(x.right?.value)+" "+(x.right?.unit??""),fmt(x.delta),(words[x.compatible?"compatible":"incompatible"]??(x.compatible?"compatible":"incompatible"))+" · "+[x.left?.day_status,x.right?.day_status].map(caption).join(" / ")];
  if(queries.some(([col,query])=>!matchesColumn(values[col],query)))continue;
  count++;if(items.length<300)items.push({values,provisional:[x.left?.day_status,x.right?.day_status].includes("provisional")});
 }
 return {count,items};
}
