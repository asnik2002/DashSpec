import test from "node:test";
import assert from "node:assert/strict";
import {fullscreenPlotHeight} from "./chart-fullscreen.mjs";
test("fullscreen uses remaining viewport height",()=>{for(const h of [720,1080,1440,2160])assert.equal(fullscreenPlotHeight(h,120,40),h-184)});
test("fullscreen accounts for footer and minimum height",()=>{assert.equal(fullscreenPlotHeight(900,100,100),676);assert.equal(fullscreenPlotHeight(100,90,100),100);assert.equal(fullscreenPlotHeight(800.5,100.2,20),656)});
