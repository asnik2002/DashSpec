// Choose an explicitly compatible fixture scope, with no state changes to the designer.
import {filterRows,assertCompatibleChartRows} from "./model.mjs";
import {advancedTypes,prepareAdvanced,layoutBeeswarm} from "./advanced-charts.mjs";
import {multiTypes,prepareMulti} from "./multi-charts.mjs";
import {extraTypes,prepareExtra} from "./extra-charts.mjs";
export function chooseCatalogScope(data,entry,candidate){
 if(data?.data_mode!=="fixture"||entry?.status!=="fixture-renderer"||entry.id!==candidate.chart)throw Error("Fixture renderer required");
 const multi=["matrix","multi-series"].includes(entry.dataset_shape),dates=[...new Set(data.metrics.map(r=>r.period.from.slice(0,10)))].sort(),products=[...new Set(data.metrics.map(r=>r.dimensions.product_id))].sort();
 for(const product of multi?[""]:products)for(const from of dates){
  const f={channel:"POLL",product,user:"",device:"",from,to:dates.at(-1)},rows=filterRows(data,f);
  if(!rows.some(r=>r.value!==null))continue;
  try{assertCompatibleChartRows(rows,{matrix:multi});if(multiTypes.includes(entry.renderer))prepareMulti(entry.renderer,rows);if(extraTypes.includes(entry.renderer))prepareExtra(entry.renderer,rows);if(Object.hasOwn(advancedTypes,entry.renderer)){const m=prepareAdvanced(entry.renderer,rows,candidate);if(entry.renderer==="beeswarm")layoutBeeswarm(m.points,560,candidate.chartHeight-77)}return {f,rows}}catch{}
 }
 throw Error("No compatible fixture scope");
}
