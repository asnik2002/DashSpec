const DIMENSIONS=new Set(["programs","users","computers"]);
export function createDataProvider({request=fetch,fixtureDaily}={}){
 const validateDate=x=>{if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x))throw Error("Invalid date");const d=new Date(x+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x)throw Error("Invalid date");return +d};
 return {async catalog({start,end,dimension,offset=0,limit=100,token,signal}){
  if(!DIMENSIONS.has(dimension)||!token||!Number.isInteger(offset)||offset<0||offset>100000||!Number.isInteger(limit)||limit<1||limit>1000)throw Error("Invalid catalog request");
  const a=validateDate(start),b=validateDate(end);if(b<=a||b-a>366*86400000)throw Error("Invalid range");
  const q=new URLSearchParams({start,end,dimension,offset,limit});
  const r=await request("/api/v1/enterprise/catalog?"+q,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
  if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();
  if(d?.data_mode!=="test_database"||d.dimension!==dimension||d.identity_kind!=="observed_sql_id"||d.offset!==offset||typeof d.has_more!=="boolean"||!Array.isArray(d.items)||d.items.length>limit||d.items.some(x=>!Number.isInteger(x.id)||x.id<1||x.id>2147483647))throw Error("Invalid catalog response");return d;
 },async daily({mode,start,end,offset=0,limit=100,token="",signal,dimension="programs",product_id=null,user_id=null,device_id=null,page_revision=null}){
  if(!["fixture","test_database"].includes(mode))throw Error("Unsupported data mode");
  if(!DIMENSIONS.has(dimension))throw Error("Invalid dimension");
  if(!Number.isInteger(offset)||offset<0||offset>100000||!Number.isInteger(limit)||limit<1||limit>1000)throw Error("Invalid page");
  const dates=[validateDate(start),validateDate(end)];if(dates[1]<=dates[0]||dates[1]-dates[0]>366*86400000)throw Error("Invalid range");
  const filters={product_id,user_id,device_id};for(const value of Object.values(filters))if(value!==null&&(!Number.isSafeInteger(value)||value<1||value>2147483647))throw Error("Invalid filter");
  const only={programs:"product_id",users:"user_id",computers:"device_id"}[dimension];if(mode==="fixture"&&Object.entries(filters).some(([key,v])=>v!==null&&key!==only))throw Error("Cross-dimension filter unavailable");
  let d;if(mode==="fixture"){if(typeof fixtureDaily!=="function")throw Error("Fixture provider unavailable");d=await fixtureDaily({start,end,offset,limit,signal,dimension,...filters})}
  else{
   if(!token)throw Error("Test token required");
   if((page_revision!==null&&(typeof page_revision!=="string"||! /^[0-9a-f]{64}$/.test(page_revision)))||(offset>0&&page_revision===null))throw Error("Page revision required or invalid");
   const params={start,end,offset,limit,dimension};for(const [key,value] of Object.entries(filters))if(value!==null)params[key]=value;
   if(page_revision!==null)params.page_revision=page_revision;
   const q=Object.entries(params).map(([k,v])=>k+"="+encodeURIComponent(v)).join("&");
   const r=await request("/api/v1/enterprise/daily?"+q,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
   if(r.status===409)throw Error("Report changed; reload from first page (HTTP 409)");
   if(!r.ok)throw Error("HTTP "+r.status);d=await r.json();
  }
  if(d?.data_mode!==mode||!Array.isArray(d.items)||d.items.length>limit||d.offset!==offset||typeof d.has_more!=="boolean"||(d.dimension&&d.dimension!==dimension))throw Error("Invalid response");
  if(mode==="test_database"&&(typeof d.page_revision!=="string"||! /^[0-9a-f]{64}$/.test(d.page_revision)||(page_revision!==null&&page_revision!==d.page_revision)))throw Error("Invalid page revision");
  return d;
 }};
}
