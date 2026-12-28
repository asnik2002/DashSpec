const DIMENSIONS=new Set(["programs","users","computers"]);
const validRevision=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const validIdentity=v=>Number.isSafeInteger(v)&&v>=1&&v<=2147483647;
function checkRevision(revision,offset){
 if((revision!==null&&!validRevision(revision))||(offset>0&&revision===null))throw Error("Page revision required or invalid");
}
function checkWindow(revision){if(revision!==null&&!validRevision(revision))throw Error("Invalid window revision")}
function checkResponseRevision(result,expected,window){
 if(!validRevision(result.window_revision)||(window!==null&&result.window_revision!==window))throw Error("Invalid window revision");
 if(!validRevision(result.page_revision)||(expected!==null&&result.page_revision!==expected))throw Error("Invalid page revision");
}

// Only adjacent, already admitted pages from the same revision may be compared.
// Keep no provider-global history or credential state; callers own their current page.
function checkAdjacentPage(current,previous,key){
 if(previous===null)return;
 const fail=()=>{throw Error("Page boundary changed; reload from first page")};
 if(!previous||current.page_revision!==previous.page_revision||current.window_revision!==previous.window_revision||
    current.dimension!==previous.dimension||current.limit!==previous.limit||
    Math.abs(current.offset-previous.offset)!==current.limit||!Array.isArray(previous.items))fail();
 const [left,right]=current.offset<previous.offset?[current,previous]:[previous,current];
 if(left.has_more!==true||left.items.length!==current.limit||!right.items.length)fail();
 const a=left.items.at(-1),b=right.items[0];
 if(!validIdentity(a?.[key])||!validIdentity(b?.[key]))fail();
 if(key==="id"){if(a.id>=b.id)fail();return}
 if(typeof a.slot_day!=="string"||typeof b.slot_day!=="string"||
    a.slot_day>b.slot_day||(a.slot_day===b.slot_day&&(a[key]>=b[key]||a.generation!==b.generation)))fail();
}

export function createDataProvider({request=fetch,fixtureDaily}={}){
 const validateDate=x=>{if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x))throw Error("Invalid date");const d=new Date(x+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x)throw Error("Invalid date");return +d};
 return {async catalog({start,end,dimension,offset=0,limit=100,token,signal,page_revision=null,window_revision=null,adjacent_page=null}){
  if(!DIMENSIONS.has(dimension)||!token||!Number.isInteger(offset)||offset<0||offset>100000||!Number.isInteger(limit)||limit<1||limit>1000)throw Error("Invalid catalog request");
  const a=validateDate(start),b=validateDate(end);if(b<=a||b-a>366*86400000)throw Error("Invalid range");
  checkRevision(page_revision,offset);checkWindow(window_revision);
  const q=new URLSearchParams({start,end,dimension,offset,limit});if(page_revision!==null)q.set("page_revision",page_revision);if(window_revision!==null)q.set("window_revision",window_revision);
  const r=await request("/api/v1/enterprise/catalog?"+q,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
  if(r.status===409)throw Error("Catalog changed; reload from first page (HTTP 409)");
  if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();
  if(d?.data_mode!=="test_database"||d.dimension!==dimension||d.identity_kind!=="observed_sql_id"||d.offset!==offset||d.limit!==limit||typeof d.has_more!=="boolean"||!Array.isArray(d.items)||d.items.length>limit||(d.has_more&&d.items.length!==limit)||d.items.some((x,i)=>!validIdentity(x?.id)||(i>0&&x.id<=d.items[i-1]?.id)))throw Error("Invalid catalog response");
  checkResponseRevision(d,page_revision,window_revision);checkAdjacentPage(d,adjacent_page,"id");return d;
 },async daily({mode,start,end,offset=0,limit=100,token="",signal,dimension="programs",product_id=null,user_id=null,device_id=null,page_revision=null,window_revision=null,adjacent_page=null}){
  if(!["fixture","test_database"].includes(mode))throw Error("Unsupported data mode");
  if(!DIMENSIONS.has(dimension))throw Error("Invalid dimension");
  if(!Number.isInteger(offset)||offset<0||offset>100000||!Number.isInteger(limit)||limit<1||limit>1000)throw Error("Invalid page");
  const dates=[validateDate(start),validateDate(end)];if(dates[1]<=dates[0]||dates[1]-dates[0]>366*86400000)throw Error("Invalid range");
  const filters={product_id,user_id,device_id};for(const [key,value] of Object.entries(filters)){
   if(Array.isArray(value)){if(mode!=="test_database"||!value.length||value.length>100||![...value].every(validIdentity))throw Error("Invalid filter");const ids=[...new Set(value)].sort((a,b)=>a-b);filters[key]=ids.length===1?ids[0]:ids;}
   else if(value!==null&&!validIdentity(value))throw Error("Invalid filter");
  }
  const only={programs:"product_id",users:"user_id",computers:"device_id"}[dimension];if(mode==="fixture"&&Object.entries(filters).some(([key,v])=>v!==null&&key!==only))throw Error("Cross-dimension filter unavailable");
  let d;if(mode==="fixture"){if(typeof fixtureDaily!=="function")throw Error("Fixture provider unavailable");d=await fixtureDaily({start,end,offset,limit,signal,dimension,...filters})}
  else{
   if(!token)throw Error("Test token required");
   checkRevision(page_revision,offset);checkWindow(window_revision);
   const params={start,end,offset,limit,dimension};for(const [key,value] of Object.entries(filters))if(value!==null)params[key]=value;
   if(page_revision!==null)params.page_revision=page_revision;if(window_revision!==null)params.window_revision=window_revision;
   const q=Object.entries(params).map(([k,v])=>k+"="+encodeURIComponent(v)).join("&");
   const r=await request("/api/v1/enterprise/daily?"+q,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
   if(r.status===409)throw Error("Report changed; reload from first page (HTTP 409)");
   if(!r.ok)throw Error("HTTP "+r.status);d=await r.json();
  }
  if(d?.data_mode!==mode||!Array.isArray(d.items)||d.items.length>limit||d.offset!==offset||typeof d.has_more!=="boolean"||(d.dimension&&d.dimension!==dimension))throw Error("Invalid response");
  if(mode==="test_database"){
   checkResponseRevision(d,page_revision,window_revision);
   if(d.dimension!==dimension||d.limit!==limit||(d.has_more&&d.items.length!==limit))throw Error("Invalid daily response");
   const metrics={programs:["unique_users","peak_users"],users:["unique_products","unique_devices"],computers:["unique_users","unique_products"]}[dimension];
   let previous=null;
   for(const row of d.items){
    if(!row||typeof row!=="object")throw Error("Invalid daily row");
    const day=validateDate(row.slot_day),id=row[only],a=row[metrics[0]],b=row[metrics[1]],n=row.observations,g=row.generation;
    if(day<dates[0]||day>=dates[1]||!validIdentity(id)||(filters[only]!==null&&(Array.isArray(filters[only])?!filters[only].includes(id):id!==filters[only]))||
       ![n,a,b,g].every(Number.isSafeInteger)||n<0||a<0||b<0||g<1||a>n||b>(dimension==="programs"?a:n)||
       (previous&&(day<previous.day||(day===previous.day&&(id<=previous.id||g!==previous.g)))))throw Error("Invalid daily row");
    previous={day,id,g};
   }
   checkAdjacentPage(d,adjacent_page,only);
  }
  return d;
 }};
}
