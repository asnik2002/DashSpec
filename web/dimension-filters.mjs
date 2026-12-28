// Shared fixture dimension semantics. Empty string = unrestricted; arrays represent OR.
// Keep scalar scopes compatible with existing bookmarks and narrow/drill actions.
export function dimensionValues(value){
 if(value===""||value==null)return [];
 const values=Array.isArray(value)?value:[value];
 if(values.length>10000||values.some(v=>typeof v!=="string"||!v||v.length>200))throw Error("Invalid dimension filter");
 return [...new Set(values)].sort();
}
export function compactDimension(values){const v=dimensionValues(values);return v.length>1?v:v[0]??""}
export function dimensionPredicate(value,computer=false){
 const values=dimensionValues(value),exact=new Set(),patterns=[];
 for(const v of values){if(computer&&v.startsWith("@contains:"))patterns.push(v.slice(10).toUpperCase());else exact.add(v)}
 if(!values.length)return ()=>true;
 if(!patterns.length)return name=>exact.has(name);
 return name=>{if(exact.has(name))return true;const normalized=String(name??"").toUpperCase();return patterns.some(p=>normalized.includes(p))};
}
export function validDimension(value){try{if(typeof value!=="string"&&(!Array.isArray(value)||!value.length))return false;dimensionValues(value);return true}catch{return false}}
// Glob matching uses bounded tokens and iterative wildcard matching, not user-controlled regex.
const normalizeSearch=value=>String(value).trim().toLocaleLowerCase();
function compileNormalizedSearch(q){
 if(!q)return ()=>true;
 if(q.length>200)return ()=>false;
 const parts=[...new Set(q.split(/[;|]/).map(v=>v.trim()).filter(Boolean))].map(part=>{
  if(/^\*+$/.test(part))return ()=>true;
  if(!/[*?\[]/.test(part))return v=>v.includes(part);
  // Common ASCII prefix/suffix glob: no token array, backtracking or per-value allocation.
  // Keep the Unicode code-point matcher for non-ASCII and complex patterns.
  if(/^[\x00-\x7f]*$/.test(part)&&!/[?\[]/.test(part)){
   const star=part.indexOf("*"),last=part.lastIndexOf("*");
   if(star===last){const prefix=part.slice(0,star),suffix=part.slice(star+1);
    return v=>v.length>=prefix.length+suffix.length&&v.startsWith(prefix)&&v.endsWith(suffix)}
  }
  const chars=Array.from(part),tokens=[];
  for(let i=0;i<chars.length;i++){
   const c=chars[i];
   if(c==="*"){if(tokens.at(-1)!=="*")tokens.push("*");continue}
   if(c==="?"){tokens.push(()=>true);continue}
   if(c==="["){
    const end=chars.indexOf("]",i+1),body=chars.slice(i+1,end);
    if(end>i&&body.length===3&&body[1]==="-"&&/^[a-z0-9]$/.test(body[0])&&/^[a-z0-9]$/.test(body[2])&&body[0]<=body[2]){
     tokens.push(x=>x>=body[0]&&x<=body[2]);i=end;continue;
    }
   }
   tokens.push(x=>x===c);
  }
  return v=>{
   const value=Array.from(v);let i=0,j=0,star=-1,retry=0;
   while(i<value.length){
    if(tokens[j]==="*"){star=j++;retry=i}
    else if(typeof tokens[j]==="function"&&tokens[j](value[i])){i++;j++}
    else if(star>=0){j=star+1;i=++retry}else return false;
   }
   while(tokens[j]==="*")j++;
   return j===tokens.length;
  };
 });
 return normalized=>parts.some(fn=>fn(normalized));
}
export function compileDimensionSearch(query){
 const match=compileNormalizedSearch(normalizeSearch(query));
 return value=>match(String(value).toLocaleLowerCase());
}
// One immutable catalogue snapshot and one cached query; callers replace the
// snapshot explicitly when options change. Repeated paging does not rescan.
export function createDimensionSearchIndex(entries){
 const records=Object.freeze(Array.from(entries,entry=>Object.freeze({value:entry.value,text:entry.text,normalized:String(entry.text).toLocaleLowerCase()})));
 let previous=null,found=records;
 return Object.freeze({search(query){
  const key=normalizeSearch(query);
  if(key!==previous){const match=compileNormalizedSearch(key);found=key?Object.freeze(records.filter(r=>match(r.normalized))):records;previous=key}
  return found;
 }});
}
export function selectDimension(select,value){
 const set=new Set(dimensionValues(value));
 for(const option of select.options)option.selected=set.size?set.has(option.value):option.value==="";
}
export function selectedDimension(select){
 return compactDimension([...select.selectedOptions].map(o=>o.value).filter(Boolean));
}
export function scopeAvailable(select,value){
 const available=new Set([...select.options].map(o=>o.value));return dimensionValues(value).every(v=>available.has(v));
}

export const filterDimensions=["product","user","device"];
export function normalizeFilterPreset(scope){
 if(!scope||typeof scope!=="object"||!["POLL","GUARD","SESS-COUNT","SESS-FLEX"].includes(scope.channel))throw Error("Invalid preset channel");
 const validDay=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!validDay(scope.from)||!validDay(scope.to)||scope.from>scope.to||filterDimensions.some(k=>!validDimension(scope[k])))throw Error("Invalid preset scope");
 return {channel:scope.channel,from:scope.from,to:scope.to,...Object.fromEntries(filterDimensions.map(k=>[k,compactDimension(scope[k])]))};
}
export function decodeFilterPresets(raw){
 if(raw==null)return [];
 if(typeof raw!=="string"||raw.length>65536)throw Error("Invalid filter preset storage");
 const items=JSON.parse(raw);
 if(!Array.isArray(items)||items.length>30)throw Error("Invalid filter presets");
 const result=items.map(({name,scope})=>{
  if(typeof name!=="string"||name!==name.trim()||!name||name.length>60)throw Error("Invalid filter preset name");
  return {name,scope:normalizeFilterPreset(scope)};
 });
 if(new Set(result.map(x=>x.name)).size!==result.length)throw Error("Duplicate filter preset");
 return result;
}
