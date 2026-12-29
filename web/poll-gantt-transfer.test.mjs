import test from "node:test";
import assert from "node:assert/strict";
import {packGanttSessions,unpackGanttSessions} from "./poll-gantt-transfer.mjs";
import {preparePackedGantt,prepareGanttDay,prepareGanttRange} from "./poll-gantt.mjs";
const rows=[
 {identity:'["AutoCAD","U1","PC1"]',start:"2026-12-27T08:00:00.000Z",end:"2026-12-27T08:05:00.000Z",minutes:5,preliminary:false},
 {identity:'["AutoCAD","U1","PC1"]',start:"2026-12-27T08:05:00.000Z",end:"2026-12-27T08:10:00.000Z",minutes:5,preliminary:true},
 {identity:'["Revit","U2","PC2"]',start:"2026-12-27T09:00:00.000Z",end:"2026-12-27T09:15:00.000Z",minutes:15,preliminary:false}
];
test("packed Gantt sessions round-trip without semantic loss",()=>{const {packed}=packGanttSessions(rows);assert.deepEqual(unpackGanttSessions(packed),rows)});
test("identity dictionary deduplicates repeated session identities",()=>{const {packed}=packGanttSessions(rows);assert.equal(packed.identities.length,2);assert.deepEqual([...packed.identityIndex],[0,0,1])});
test("transfer list contains four exact ArrayBuffers",()=>{const {packed,transfer}=packGanttSessions(rows);assert.equal(transfer.length,4);assert.deepEqual(transfer,[packed.starts.buffer,packed.ends.buffer,packed.identityIndex.buffer,packed.flags.buffer])});
test("empty dataset round-trips",()=>{const {packed,transfer}=packGanttSessions([]);assert.deepEqual(unpackGanttSessions(packed),[]);assert.equal(transfer.length,4)});
test("packer rejects invalid identity, timestamps, duration and flags",()=>{assert.throws(()=>packGanttSessions([ {...rows[0],identity:4} ]));assert.throws(()=>packGanttSessions([ {...rows[0],start:"bad"} ]));assert.throws(()=>packGanttSessions([ {...rows[0],minutes:6} ]));assert.throws(()=>packGanttSessions([ {...rows[0],preliminary:0} ]))});
test("unpacker rejects inconsistent typed array lengths",()=>{const {packed}=packGanttSessions(rows);assert.throws(()=>unpackGanttSessions({...packed,ends:new Float64Array(1)}))});
test("unpacker rejects invalid dictionary indices and flags",()=>{const {packed}=packGanttSessions(rows);const badIndex={...packed,identityIndex:new Uint32Array([99,0,1])};assert.throws(()=>unpackGanttSessions(badIndex));const badFlag={...packed,flags:new Uint8Array([0,2,0])};assert.throws(()=>unpackGanttSessions(badFlag))});
test("structured clone transfer detaches sender buffers and preserves payload",()=>{const {packed,transfer}=packGanttSessions(rows);const clone=structuredClone(packed,{transfer});assert.equal(packed.starts.byteLength,0);assert.deepEqual(unpackGanttSessions(clone),rows)});

test("native packed day matches object calculation",()=>{const {packed}=packGanttSessions(rows);assert.deepEqual(preparePackedGantt(packed,"2026-12-27","2026-12-27",undefined,"day"),prepareGanttDay(rows,"2026-12-27"))});
test("native packed range matches object calculation including indices",()=>{const {packed}=packGanttSessions(rows);assert.deepEqual(preparePackedGantt(packed,"2026-12-26","2026-12-28"),prepareGanttRange(rows,"2026-12-26","2026-12-28"))});
test("native packed calculation rejects overlapping sessions",()=>{const {packed}=packGanttSessions([rows[0],rows[0]]);assert.throws(()=>preparePackedGantt(packed,"2026-12-27"))});
test("native packed calculation clips midnight and merges equivalent identities",()=>{const a={...rows[0],start:"2026-12-26T23:55:00.000Z",end:"2026-12-27T00:05:00.000Z",minutes:10},b={...rows[1],identity:JSON.stringify(JSON.parse(rows[1].identity),null,2)};const input=[a,b];assert.deepEqual(preparePackedGantt(packGanttSessions(input).packed,"2026-12-27","2026-12-27",undefined,"day"),prepareGanttDay(input,"2026-12-27"))});
