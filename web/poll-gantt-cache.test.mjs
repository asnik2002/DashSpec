import test from "node:test";
import assert from "node:assert/strict";
import {createGanttModelCache} from "./poll-gantt-cache.mjs";
const model=(intervals)=>({intervals});
test("cache returns model for exact generation and window",()=>{const c=createGanttModelCache();const m=model(10);c.set("g1","day","2026-01-01","2026-01-01",m);assert.equal(c.get("g1","day","2026-01-01","2026-01-01"),m);assert.equal(c.get("g2","day","2026-01-01","2026-01-01"),null)});
test("cache isolates different periods and kinds",()=>{const c=createGanttModelCache();c.set("g","day","a","a",model(1));c.set("g","range","a","b",model(2));assert.equal(c.stats.entries,2);assert.equal(c.get("g","day","a","b"),null)});
test("LRU evicts least recently used entry",()=>{const c=createGanttModelCache({maxEntries:2});const a=model(1),b=model(1),d=model(1);c.set("g","day","a","a",a);c.set("g","day","b","b",b);c.get("g","day","a","a");c.set("g","day","c","c",d);assert.equal(c.get("g","day","b","b"),null);assert.equal(c.get("g","day","a","a"),a)});
test("cache respects interval memory budget",()=>{const c=createGanttModelCache({maxIntervals:5});assert.equal(c.set("g","day","a","a",model(6)),false);c.set("g","day","a","a",model(3));c.set("g","day","b","b",model(3));assert.equal(c.stats.intervals,3);assert.equal(c.stats.entries,1)});
test("generation invalidation removes only matching generation",()=>{const c=createGanttModelCache();c.set("g1","day","a","a",model(2));c.set("g2","day","a","a",model(3));c.clearGeneration("g1");assert.equal(c.get("g1","day","a","a"),null);assert.ok(c.get("g2","day","a","a"));assert.equal(c.stats.intervals,3)});
test("clear releases all cached models",()=>{const c=createGanttModelCache();c.set("g","day","a","a",model(4));c.clear();assert.deepEqual(c.stats.entries,0);assert.equal(c.stats.intervals,0)});

test("identity invalidation removes only matching generation and lane models",()=>{const c=createGanttModelCache();const a={intervals:2,lanes:[{key:"A"}]},b={intervals:3,lanes:[{key:"B"}]},other={intervals:4,lanes:[{key:"A"}]};c.set("g","day","a","a",a);c.set("g","range","a","b",b);c.set("other","day","a","a",other);assert.equal(c.invalidateIdentities("g",["A"]),1);assert.equal(c.get("g","day","a","a"),null);assert.equal(c.get("g","range","a","b"),b);assert.equal(c.get("other","day","a","a"),other)});
