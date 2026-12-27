// Shared local heatmap presentation. Historic preset keys are retained for saved settings.
const heatPalettes={
 "#35aeb8":["#e1f5f6","#a8dfe3","#35aeb8","#087580"],
 "#39b7bd":["#00a83b","#d7f000","#ffb000","#e60026"],
 "#247a3b":["#004d20","#00b84a","#a6e600","#fff000"],
 "#2457c5":["#102a83","#087fe8","#00d5e8","#fff000"],
 "#a13acb":["#35106f","#8a20c9","#f0009b","#ffcf33"],
 "#008f9d":["#003b66","#007f9e","#00d5c0","#b7ff35"],
 "#cf3c21":["#172554","#075bba","#f0d000","#ff3b18"],
 "#39804a":["#440154","#31688e","#35b779","#fde725"],
 "#777777":["#202020","#777777","#c9c9c9","#ffffff"]
};
export const heatPaletteNames={
 "#35aeb8":["Бирюзовая классическая (пиковая карта)","Classic teal (peak map)"],
 "#39b7bd":["Зелёный → жёлтый → красный","Green → yellow → red"],
 "#247a3b":["Зелёные оттенки","Green shades"],
 "#2457c5":["Синий → голубой → жёлтый","Blue → cyan → yellow"],
 "#a13acb":["Фиолетовый → розовый → жёлтый","Purple → pink → yellow"],
 "#008f9d":["Бирюзовый → синий → лаймовый","Teal → blue → lime"],
 "#cf3c21":["Холодный → горячий","Cold → hot"],
 "#39804a":["Viridis","Viridis"],
 "#777777":["Монохромный","Monochrome"]
};
export const defaultHeatPalette="#39b7bd";
export function validateHeatColor(value){
 if(typeof value!=="string"||!/^#[0-9a-f]{6}$/i.test(value))throw Error("Invalid heatmap colour");
 return value.toLowerCase();
}
const rgb=h=>[1,3,5].map(n=>parseInt(h.slice(n,n+2),16));
const hex=values=>"#"+values.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
const mix=(a,b,t)=>hex(rgb(a).map((v,j)=>v+(rgb(b)[j]-v)*t));
export function heatColor(value,max,preset=defaultHeatPalette){
 const key=validateHeatColor(preset),stops=Object.hasOwn(heatPalettes,key)?heatPalettes[key]:[mix("#ffffff",key,.16),key,mix(key,"#000000",.32)];
 if(value===null)return null;
 if(!Number.isFinite(value)||value<0||!Number.isFinite(max)||max<0)throw Error("Invalid heatmap measure");
 const t=Math.max(0,Math.min(1,max>0?value/max:0))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(t));
 return mix(stops[i],stops[i+1],t-i);
}
export function heatTextColor(background){
 const c=rgb(validateHeatColor(background)).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const l=.2126*c[0]+.7152*c[1]+.0722*c[2];
 return (l+.05)/.05>=1.05/(l+.05)?"#000000":"#ffffff";
}
export function paintHeatCell(node,value,max,preset,textColor="auto"){
 const background=heatColor(value,max,preset);
 if(background===null){node.classList.add("heat-missing");return}
 // CSSOM may normalize a hex colour to rgb(...); calculate contrast from original hex.
 node.style.backgroundColor=background;node.style.color=textColor==="auto"?heatTextColor(background):validateHeatColor(textColor);
}
export function heatPaletteControl(lang,color,onChange){
 const en=lang==="en",label=document.createElement("label"),select=document.createElement("select");
 label.textContent=en?"Heatmap colour palette":"Цветовая схема тепловой карты";
 const key=validateHeatColor(color);
 for(const [id,names] of Object.entries(heatPaletteNames)){const o=document.createElement("option");o.textContent=names[en?1:0];o.value=id;select.append(o)}
 if(!Object.hasOwn(heatPaletteNames,key)){const o=document.createElement("option");o.textContent=(en?"Custom: ":"Свой цвет: ")+key;o.value=key;select.append(o)}
 select.value=key;select.onchange=()=>onChange(select.value);label.append(select);return label;
}
export function heatLegend(lang,max,preset,textColor="auto"){
 const en=lang==="en",legend=document.createElement("div");legend.className="heat-palette-legend";
 legend.setAttribute("aria-label",en?"Colour scale":"Цветовая шкала");
 for(const ratio of [0,.25,.5,.75,1]){
  const swatch=document.createElement("span");swatch.className="heat-swatch";
  swatch.textContent=Number((ratio*max).toFixed(2)).toLocaleString();paintHeatCell(swatch,ratio*max,max,preset,textColor);legend.append(swatch);
 }
 const missing=document.createElement("span");missing.textContent=en?"· Not observed":"· Нет наблюдений";missing.className="heat-missing";legend.append(missing);return legend;
}
