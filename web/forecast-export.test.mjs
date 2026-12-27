import test from "node:test";import assert from "node:assert/strict";import {forecastTsv} from "./forecast-export.mjs";
test("NULL remains blank in TSV rather than being converted to zero",()=>{assert.equal(forecastTsv(["known","unknown"],[[0,null]]),"known\tunknown\r\n0\t")});
test("formula-like text is escaped in clipboard export",()=>{assert.equal(forecastTsv(["value"],[["=1+1"]]),"value\r\n'=1+1")});
