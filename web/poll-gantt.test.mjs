import test from "node:test";
import assert from "node:assert/strict";
import {ganttDay} from "./poll-gantt.mjs";
const session=(product,user,device,start,end)=>({identity:JSON.stringify([product,user,device]),start,end,minutes:(Date.parse(end)-Date.parse(start))/60000,preliminary:false});
test("Gantt separates software/user/computer identity lanes",()=>{const m=ganttDay([session("AutoCAD","U1","PC1","2026-12-27T08:00:00Z","2026-12-27T09:00:00Z"),session("Revit","U1","PC2","2026-12-27T10:00:00Z","2026-12-27T11:00:00Z")],"2026-12-27");assert.equal(m.totalLanes,2);assert.ok(m.lanes.every(x=>x.user==="U1"));assert.equal(m.intervals,2)});
test("Gantt clips intervals to selected UTC day",()=>{const m=ganttDay([session("AutoCAD","U1","PC1","2026-12-26T23:55:00Z","2026-12-27T00:10:00Z")],"2026-12-27");assert.equal(m.lanes[0].intervals[0].minutes,10);assert.equal(m.lanes[0].intervals[0].clippedStart,true)});
test("Gantt rejects overlapping intervals for same identity",()=>assert.throws(()=>ganttDay([session("A","U","PC","2026-12-27T08:00:00Z","2026-12-27T09:00:00Z"),session("A","U","PC","2026-12-27T08:30:00Z","2026-12-27T09:30:00Z")],"2026-12-27")));
test("Gantt lane paging is bounded",()=>{const rows=Array.from({length:3},(_,i)=>session("A","U"+i,"PC"+i,"2026-12-27T08:00:00Z","2026-12-27T08:05:00Z"));const m=ganttDay(rows,"2026-12-27",{size:2});assert.equal(m.totalLanes,3);assert.equal(m.lanes.length,2);assert.equal(m.pages,2)});

test("equivalent JSON identities share a lane",()=>{const a=session("A","U","PC","2026-12-27T08:00:00Z","2026-12-27T08:05:00Z"),b=session("A","U","PC","2026-12-27T08:05:00Z","2026-12-27T08:10:00Z");b.identity=JSON.stringify(["A","U","PC"],null,2);const m=ganttDay([a,b],"2026-12-27");assert.equal(m.totalLanes,1);assert.equal(m.intervals,2)});
