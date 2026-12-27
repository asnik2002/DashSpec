export function createGanttModelCache({maxEntries=4,maxIntervals=1500000}={}){
 if(!Number.isInteger(maxEntries)||maxEntries<1||!Number.isInteger(maxIntervals)||maxIntervals<1)throw Error("Invalid Gantt cache limits");
 const entries=new Map();let intervals=0;
 const validateLimit=n=>Number.isSafeInteger(n)&&n>0;
 const keyOf=(generation,kind,from,to)=>JSON.stringify([generation,kind,from,to]);
 const weight=model=>Number.isSafeInteger(model?.intervals)&&model.intervals>=0?model.intervals:null;
 function trim(){while(entries.size>maxEntries||intervals>maxIntervals){const [key,item]=entries.entries().next().value;entries.delete(key);intervals-=item.weight}}
 return {
  resize(limits={}){const nextEntries=limits.maxEntries??maxEntries,nextIntervals=limits.maxIntervals??maxIntervals;if(!validateLimit(nextEntries)||!validateLimit(nextIntervals))throw Error("Invalid Gantt cache limits");maxEntries=nextEntries;maxIntervals=nextIntervals;trim();},
  get(generation,kind,from,to){const key=keyOf(generation,kind,from,to),item=entries.get(key);if(!item)return null;entries.delete(key);entries.set(key,item);return item.model},
  set(generation,kind,from,to,model){const key=keyOf(generation,kind,from,to),old=entries.get(key);if(old){intervals-=old.weight;entries.delete(key)}const w=weight(model);if(w===null||w>maxIntervals)return false;entries.set(key,{generation,from,to,model,weight:w});intervals+=w;trim();return entries.has(key)},
  invalidateIdentities(generation,identities){const changed=new Set(identities);let removed=0;for(const [key,item] of entries){if(!Object.is(item.generation,generation))continue;const lanes=item.model?.lanes??[];if(lanes.some(lane=>changed.has(lane.key))){entries.delete(key);intervals-=item.weight;removed++}}return removed},
  invalidateWindow(generation,from,to){if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw Error("Invalid invalidation window");let removed=0;for(const [key,item] of entries){if(!Object.is(item.generation,generation))continue;if(item.from<=to&&item.to>=from){entries.delete(key);intervals-=item.weight;removed++}}return removed},
  clearGeneration(generation){for(const [key,item] of entries){if(Object.is(item.generation,generation)){entries.delete(key);intervals-=item.weight}}},
  clear(){entries.clear();intervals=0},
  get stats(){return {entries:entries.size,intervals,maxEntries,maxIntervals}}
 };
}

 // Device memory is a coarse total-RAM hint, not free memory or a heap measurement.
export function ganttCacheBudget(deviceMemory,overrides={}){
 const memory=typeof deviceMemory==="number"&&Number.isFinite(deviceMemory)&&deviceMemory>0?deviceMemory:null;
 const defaults=memory===null?{maxEntries:4,maxIntervals:1500000}:memory<=2?{maxEntries:2,maxIntervals:250000}:memory<=4?{maxEntries:3,maxIntervals:750000}:{maxEntries:4,maxIntervals:1500000};
 for(const key of ["maxEntries","maxIntervals"]){const value=overrides[key];if(Number.isSafeInteger(value)&&value>0)defaults[key]=value}
 return defaults;
}
