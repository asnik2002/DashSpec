import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {aggregatePollStream} from "../web/poll-stream-aggregate.mjs";
const n=Number(process.argv[2]||1000000),width=1000;
assert.ok(Number.isSafeInteger(n)&&n>0&&n<=10000000&&n%width===0);
function* rows(){
 const base=Date.UTC(2026,0,1),source={channel_id:"POLL",source_id:"SRC-POLL"};
 for(let off=0;off<n;off+=width){const slot=off/width,b=base+(slot+1)*300000,period={from:new Date(b-300000).toISOString(),to:new Date(b).toISOString()};
 for(let i=0;i<width;i++)yield {source,period,authorization_context:"fixture-only",definition_version:"fixture-poll-presence-v2",dimensions:{product_id:"P"+i%10,user_id:"U"+Math.floor(i/2),device_id:"D"+i},day_status:"closed",quality:"confirmed",coverage:1,value:1};}
}
const start=performance.now(),result=aggregatePollStream(rows()),ms=performance.now()-start;
assert.equal(result.observations,n);assert.equal(result.deviceMinutes,n*5);assert.equal(result.userMinutes,n*2.5);assert.equal(result.sessionCount,width);
console.log(JSON.stringify({mode:"synthetic sorted stream, summary only",n,ms:Math.round(ms),maxRSSKiB:process.resourceUsage().maxRSS,result}));
