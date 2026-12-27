import test from "node:test";import assert from "node:assert/strict";import {virtualReportWindow} from "./report-window.mjs";
test("virtual window bounds large table and includes overscan",()=>{const w=virtualReportWindow(100000,3400,34,340,4);assert.equal(w.start,96);assert.equal(w.end,118);assert.equal(w.top,3264);assert.equal(w.bottom,(100000-118)*34)});
test("virtual window handles empty and end of table",()=>{assert.deepEqual(virtualReportWindow(0,0),{start:0,end:0,top:0,bottom:0,total:0});const w=virtualReportWindow(20,1e6,34,340,4);assert.equal(w.end,20);assert.equal(w.bottom,0)});
test("virtual window rejects invalid dimensions",()=>{assert.throws(()=>virtualReportWindow(-1,0));assert.throws(()=>virtualReportWindow(10,0,10));assert.throws(()=>virtualReportWindow(10,-1))});
