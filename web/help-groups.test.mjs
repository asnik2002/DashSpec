import test from "node:test";
import assert from "node:assert/strict";
import {analyticsHelpDomain,analyticsHelpTopics} from "./help-groups.mjs";
import {recentDaysRange} from "./overview-model.mjs";
test("analytics help belongs to a single domain",()=>{
 const topics=[["Аналитика — графики","x"],["Аналитика утилит — показатели","y"],["Analytics — charts","z"],["Utility analytics","a"],["Filters","b"]];
 assert.deepEqual(analyticsHelpTopics(topics,"software"),[topics[0],topics[2]]);
 assert.deepEqual(analyticsHelpTopics(topics,"utilities"),[topics[1],topics[3]]);
 assert.equal(analyticsHelpDomain("Filters"),null);
});
test("first range is thirty inclusive days; week fallback is seven",()=>{
 let now=new Date("2026-12-28T00:00:00Z");
 assert.deepEqual(recentDaysRange(now),{from:"2026-11-29",to:"2026-12-28"});
 assert.deepEqual(recentDaysRange(now,7),{from:"2026-12-22",to:"2026-12-28"});
});
