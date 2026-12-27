import test from "node:test";
import assert from "node:assert/strict";
import { forecastTsv, forecastWorkbook } from "../web/forecast-export.mjs";

test("forecast TSV neutralizes formula-like text after leading whitespace and controls",()=>{
 const text=forecastTsv(["Name","Value"],[
  [" =1+1",null],["\t@SUM(1,2)",0],["\uFEFF+1",-2],["\u0000-1",1],["normal\r\nname",3]
 ]);
 assert.equal(text,"Name\tValue\r\n' =1+1\t\r\n' @SUM(1,2)\t0\r\n'\uFEFF+1\t-2\r\n' -1\t1\r\nnormal  name\t3");
});

test("forecast workbook stores literal text, numeric zero and unknown separately with fixture evidence",async()=>{
 const blob=forecastWorkbook(["Product","Purchased"],[["=2+2",null],["A<&",0],["B",5]],[["Period","2026"]]);
 assert.equal(blob.type,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
 const bytes=new Uint8Array(await blob.arrayBuffer()),v=new DataView(bytes.buffer),decoder=new TextDecoder(),files=new Map();
 let off=0;
 while(v.getUint32(off,true)===0x04034b50){
  const length=v.getUint32(off+18,true),nameLength=v.getUint16(off+26,true),extraLength=v.getUint16(off+28,true);
  assert.equal(v.getUint16(off+8,true),0);
  const start=off+30+nameLength+extraLength;
  const name=decoder.decode(bytes.subarray(off+30,off+30+nameLength));
  assert.ok(!files.has(name)); files.set(name,decoder.decode(bytes.subarray(start,start+length)));
  off=start+length;
 }
 assert.equal(v.getUint32(off,true),0x02014b50);
 assert.equal(v.getUint32(bytes.length-22,true),0x06054b50);
 assert.equal(v.getUint32(bytes.length-6,true),off);
 assert.equal(files.size,6);
 const sheet=files.get("xl/worksheets/sheet1.xml");
 assert.match(sheet,/<c r="A2" t="inlineStr"><is><t xml:space="preserve">=2\+2<\/t>/);
 assert.match(sheet,/<c r="B2" t="inlineStr"><is><t xml:space="preserve"><\/t>/);
 assert.match(sheet,/<c r="B3"><v>0<\/v><\/c>/);
 assert.match(sheet,/A&lt;&amp;/);
 assert.doesNotMatch(sheet,/<f[ >]/);
 assert.match(files.get("xl/worksheets/sheet2.xml"),/fixture \(synthetic; not production evidence\)/);
 for(const [name,xml] of files) if(name.endsWith(".rels")) assert.doesNotMatch(xml,/TargetMode="External"/i);
});
