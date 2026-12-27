// Bounded daily selection cache. Never caches mutable snapshots.
export function createDailySelectionCache({maxDays=366,maxRows=250000}={}){
 if(!Number.isSafeInteger(maxDays)||maxDays<1||!Number.isSafeInteger(maxRows)||maxRows<1)throw Error("Invalid cache limits");
 const entries=new Map();let retained=0,hits=0,misses=0;
 return {select(key,load){if(entries.has(key)){const rows=entries.get(key);entries.delete(key);entries.set(key,rows);hits++;return rows}misses++;const rows=Object.freeze(load().slice());if(rows.length>maxRows)return rows;while(entries.size&&(entries.size>=maxDays||retained+rows.length>maxRows)){const k=entries.keys().next().value;retained-=entries.get(k).length;entries.delete(k)}entries.set(key,rows);retained+=rows.length;return rows},stats(){return {hits,misses,entries:entries.size,retained}},clear(){entries.clear();retained=hits=misses=0}};
}
