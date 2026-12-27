export function createDataProvider({request=fetch,fixtureDaily}={}){
 return {async daily({mode,start,end,offset=0,limit=100,token="",signal}){
  if(!["fixture","test_database"].includes(mode))throw Error("Unsupported data mode");
  if(!Number.isInteger(offset)||offset<0||offset>100000||!Number.isInteger(limit)||limit<1||limit>1000)throw Error("Invalid page");
  const dates=[start,end].map(x=>{if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x))throw Error("Invalid date");const d=new Date(x+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x)throw Error("Invalid date");return +d});
  if(dates[1]<=dates[0]||dates[1]-dates[0]>366*86400000)throw Error("Invalid range");
  let d;
  if(mode==="fixture"){if(typeof fixtureDaily!=="function")throw Error("Fixture provider unavailable");d=await fixtureDaily({start,end,offset,limit,signal})}
  else{
   if(!token)throw Error("Test token required");
   const q=Object.entries({start,end,offset,limit}).map(([k,v])=>k+"="+encodeURIComponent(v)).join("&");
   const r=await request("/api/v1/enterprise/daily?"+q,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
   if(!r.ok)throw Error("HTTP "+r.status);
   d=await r.json();
  }
  if(d?.data_mode!==mode||!Array.isArray(d.items)||d.items.length>limit||d.offset!==offset||typeof d.has_more!=="boolean")throw Error("Invalid response");
  return d;
 }};
}
