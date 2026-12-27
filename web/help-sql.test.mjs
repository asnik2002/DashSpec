import test from "node:test";import assert from "node:assert/strict";import {sqlHelpPages} from "./help-sql.mjs";
test("SQL help headings are localized",()=>{assert.match(sqlHelpPages("ru")[0][0],/^Консоль SQL/);assert.match(sqlHelpPages("en")[0][0],/^SQL console/);assert.equal(sqlHelpPages("ru").length,9);assert.equal(sqlHelpPages("en").length,9)});
