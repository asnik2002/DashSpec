import test from "node:test";
import assert from "node:assert/strict";
import {heatColor,heatPaletteNames,heatTextColor,paintHeatCell,validateHeatColor} from "../web/heat-palette.mjs";
import {utilityHourMatrix} from "../web/source-data.mjs";
test("legacy heat palettes and classic teal have visible endpoints; custom colours retained, missing is not zero",()=>{
 assert.deepEqual(Object.keys(heatPaletteNames).sort(),["#35aeb8","#39b7bd","#247a3b","#2457c5","#a13acb","#008f9d","#cf3c21","#39804a","#777777"].sort());
 assert.equal(heatColor(0,100,"#35aeb8"),"#e1f5f6");assert.equal(heatColor(100,100,"#35aeb8"),"#087580");
 assert.equal(heatColor(0,100),"#00a83b");assert.equal(heatColor(100,100),"#e60026");
 for(const key of Object.keys(heatPaletteNames)){assert.notEqual(heatColor(0,20,key),heatColor(20,20,key));assert.equal(heatColor(null,20,key),null)}
 assert.equal(heatColor(0,0),"#00a83b");assert.notEqual(heatColor(10,20,"#123456"),heatColor(10,20));
 for(const bad of ["rgb(0,0,0)","url(x)","#000","__proto__",null])assert.throws(()=>validateHeatColor(bad));
 assert.throws(()=>heatColor(-1,10));assert.throws(()=>heatColor(1,NaN));
});
test("all preset gradients choose readable text even when browser CSSOM serializes hex as rgb",()=>{
 const luminosity=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
 for(const key of [...Object.keys(heatPaletteNames),"#123456"])for(let i=0;i<=100;i++){
  const a=heatColor(i,100,key),b=heatTextColor(a),x=luminosity(a),y=luminosity(b);
  assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5);
 }
 const style={set backgroundColor(v){this.raw=v},get backgroundColor(){return "rgb(0, 168, 59)"}};
 const cell={style,classList:{add(){throw Error("Unexpected missing")}}};paintHeatCell(cell,0,10,"#39b7bd");assert.equal(style.color,heatTextColor("#00a83b"));
 let missing=false;paintHeatCell({style:{},classList:{add(x){missing=x==="heat-missing"}}},null,0,"#39b7bd");assert.ok(missing);
});
test("utility hour matrix reconciles events in one pass without treating unobserved hours as zero",()=>{
 const rows=[{utility:"A",time:"2026-12-26T08:00:00Z"},{utility:"A",time:"2026-12-26T08:05:00Z"},{utility:"A",time:"2026-12-26T09:00:00Z"},{utility:"B",time:"2026-12-26T08:00:00Z"}];
 const m=utilityHourMatrix(rows);assert.equal(m.max,2);assert.equal(m.rows[0].cells[8],2);assert.equal(m.rows[0].cells[9],1);assert.equal(m.rows[1].cells[9],null);assert.equal(m.rows.reduce((a,b)=>a+b.total,0),rows.length);assert.deepEqual(utilityHourMatrix([]),{max:0,rows:[]});
 assert.throws(()=>utilityHourMatrix([{utility:"A",time:"2026-12-26T25:00:00Z"}]));
});

test("explicit heatmap foreground remains configurable; invalid colours rejected",()=>{
 const cell={style:{},classList:{add(){throw Error("Unexpected missing")}}};
 for(const color of ["#000000","#ffffff","#223344"]){paintHeatCell(cell,5,10,"#35aeb8",color);assert.equal(cell.style.color,color)}
 paintHeatCell(cell,5,10,"#35aeb8","auto");assert.equal(cell.style.color,heatTextColor(cell.style.backgroundColor));
 assert.throws(()=>paintHeatCell(cell,5,10,"#35aeb8","url(x)"));
});
