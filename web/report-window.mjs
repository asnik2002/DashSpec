// Bounded presentation: exact filtering before paging, no truncation of underlying report totals.
export function pageReportRows(rows,{page=0,size=50,match=()=>true}={}){
 if(!Array.isArray(rows)||!Number.isSafeInteger(page)||page<0||![25,50,100,200].includes(size)||typeof match!=="function")throw Error("Invalid report page");
 let count=0;const window=[],tail=new Array(size);
 for(const r of rows){if(!match(r))continue;tail[count%size]=r;if(Math.floor(count/size)===page)window.push(r);count++}
 const pages=Math.max(1,Math.ceil(count/size)),index=Math.min(page,pages-1);
 if(index!==page){const length=count-index*size;for(let i=0;i<length;i++)window.push(tail[i])}
 return {rows:window,total:count,index,pages,sourceTotal:rows.length};
}
// Aggregate adjacent distinct numeric values into at most 'limit' bins, preserving frequency.
export function boundedFrequency(values,limit=48){
 if(!Array.isArray(values)||!Number.isInteger(limit)||limit<1||limit>100)throw Error("Invalid distribution");
 const counts=new Map();for(const v of values){if(!Number.isFinite(v)||v<0)throw Error("Invalid known value");counts.set(v,(counts.get(v)||0)+1)}
 const distinct=[...counts].sort((a,b)=>a[0]-b[0]),step=Math.max(1,Math.ceil(distinct.length/limit)),bins=[];
 for(let i=0;i<distinct.length;i+=step){const end=Math.min(i+step,distinct.length);let count=0;for(let j=i;j<end;j++)count+=distinct[j][1];bins.push({min:distinct[i][0],max:distinct[end-1][0],count})}
 return {bins,distinct:distinct.length,total:values.length,grouped:distinct.length>limit}
}

// Bounded DOM window for an already filtered/paged table. Does not alter data totals or export.
export function virtualReportWindow(total,scrollTop,rowHeight=34,viewportHeight=420,overscan=6){
 if(!Number.isSafeInteger(total)||total<0||!Number.isFinite(scrollTop)||scrollTop<0||!Number.isInteger(rowHeight)||rowHeight<16||rowHeight>100||!Number.isFinite(viewportHeight)||viewportHeight<=0||!Number.isSafeInteger(overscan)||overscan<0||overscan>32)throw Error("Invalid virtual table viewport");
 const maxVisible=Math.ceil(viewportHeight/rowHeight)+2*overscan;
 const start=Math.min(Math.max(0,total-maxVisible),Math.max(0,Math.floor(scrollTop/rowHeight)-overscan));
 const end=Math.min(total,start+maxVisible);
 return {start,end,top:start*rowHeight,bottom:(total-end)*rowHeight,total};
}
