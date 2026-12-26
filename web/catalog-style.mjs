import {defaultSettings,validateSettings} from "./model.mjs";
const common=["color","fontSize","chartHeight","xLabel","yLabel","legend","bulletTarget","bins","densityBandwidth","cusumTarget","annotation"];
const extra=["rotation","elevation","perspective","threshold","reversalBoxes","verticalScale","markerSize","showAxes","showGrid","showValues"];
const prefix="dashspec.fixture.catalog.style.v1.";
export function catalogStyle(entry,input,catalog,theme="dark"){
 if(!entry||!catalog.some(x=>x.id===entry.id&&x.status===entry.status)||!["fixture-renderer","technical-renderer"].includes(entry.status)||!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>![...common,...extra].includes(k)))throw Error("Invalid catalog profile");
 const technical=entry.status==="technical-renderer",base={...defaultSettings,theme,chart:technical?"c1":entry.id,cusumTarget:entry.id==="c119"?5:null};
 for(const k of common)if(Object.hasOwn(input,k))base[k]=input[k];
 const valid=validateSettings(base,catalog),profile={...Object.fromEntries(common.map(k=>[k,valid[k]])),rotation:35,elevation:28,perspective:0,threshold:2,reversalBoxes:3,verticalScale:1,markerSize:5,showAxes:true,showGrid:true,showValues:false};
 for(const k of extra)if(Object.hasOwn(input,k))profile[k]=input[k];
 if(!Number.isFinite(profile.rotation)||profile.rotation< -180||profile.rotation>180||!Number.isFinite(profile.elevation)||profile.elevation<5||profile.elevation>85||!Number.isFinite(profile.perspective)||profile.perspective<0||profile.perspective>.85||!Number.isFinite(profile.threshold)||profile.threshold<.01||profile.threshold>1000||!Number.isInteger(profile.reversalBoxes)||profile.reversalBoxes<1||profile.reversalBoxes>10||!Number.isFinite(profile.verticalScale)||profile.verticalScale<.5||profile.verticalScale>1.5||!Number.isInteger(profile.markerSize)||profile.markerSize<2||profile.markerSize>12||["showAxes","showGrid","showValues"].some(k=>typeof profile[k]!=="boolean"))throw Error("Invalid chart options");
 return {profile,candidate:technical?{...valid,...Object.fromEntries(extra.map(k=>[k,profile[k]]))}:valid};
}
export function readCatalogStyle(entry,catalog,theme,storage=localStorage){
 try{const raw=storage.getItem(prefix+entry.id);if(raw&&raw.length<=4096)return catalogStyle(entry,JSON.parse(raw),catalog,theme)}catch{}
 return catalogStyle(entry,{},catalog,theme);
}
export function saveCatalogStyle(entry,profile,catalog,theme,storage=localStorage){
 const v=catalogStyle(entry,profile,catalog,theme);storage.setItem(prefix+entry.id,JSON.stringify(v.profile));return v;
}
export function resetCatalogStyle(entry,catalog,theme,storage=localStorage){storage.removeItem(prefix+entry.id);return catalogStyle(entry,{},catalog,theme)}
