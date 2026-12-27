import test from "node:test";import assert from "node:assert/strict";import {execute,tokenize} from "./query-engine.mjs";
const source={products:[{product:"A",purchased:null},{product:"B",purchased:2}],processes:[],utilities:[]};
test("NULL does not satisfy ordinary comparison",()=>assert.deepEqual(execute("SELECT product FROM software WHERE purchased != 1",source).rows,[["B"]]));
test("only a single read-only statement is accepted",()=>{for(const q of ["DELETE FROM software","SELECT * FROM software; SELECT * FROM software","SELECT * FROM constructor"])assert.throws(()=>execute(q,source))});
test("shared lexer handles quoted strings and comments",()=>assert.deepEqual(tokenize("SELECT 'a''b' -- comment\nFROM software").map(t=>t.v),["SELECT","'a''b'","FROM","software"]));
test("query length bounded",()=>assert.throws(()=>tokenize(" ".repeat(16001))));
