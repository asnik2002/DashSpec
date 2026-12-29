// Local fixture layout profiles for additional report forms. No permissions or source data in settings.
export const sectionIds=Object.freeze({utilities:Object.freeze(["kpis","utility","table"]),utilityAnalytics:Object.freeze(["kpis","location","project","utility","product","user","hour","heat"]),utilitySources:Object.freeze(["table"]),sources:Object.freeze(["tabs","table"]),editor:Object.freeze(["kpis","charts","table"]),compare:Object.freeze(["table"]),catalog:Object.freeze(["preview","table"]),agent:Object.freeze(["policy","programs"])});
export function defaultSectionLayout(view){
 if(!Object.hasOwn(sectionIds,view))throw Error("Unknown form layout");
 return {order:[...sectionIds[view]],items:Object.fromEntries(sectionIds[view].map(id=>[id,{wide:["kpis","table","heat","tabs","charts","preview","policy","programs"].includes(id),visible:true,height:0}]))};
}
export function validateSectionLayout(view,input){
 const base=defaultSectionLayout(view),ids=base.order;
 if(!input||typeof input!=="object"||Object.keys(input).sort().join()!=="items,order"||!Array.isArray(input.order)||input.order.length!==ids.length||new Set(input.order).size!==ids.length||!input.order.every(id=>ids.includes(id))||!input.items||Object.keys(input.items).length!==ids.length)throw Error("Invalid layout");
 for(const id of ids){const v=input.items[id];if(!v||Object.keys(v).sort().join()!=="height,visible,wide"||typeof v.visible!=="boolean"||typeof v.wide!=="boolean"||!Number.isInteger(v.height)||v.height<0||v.height>720||(v.height!==0&&v.height<120)||v.height%20!==0)throw Error("Invalid widget settings")}
 if(!ids.some(id=>input.items[id].visible))throw Error("At least one visible element required");
 return structuredClone(input);
}
export function moveSection(view,layout,id,offset){const p=validateSectionLayout(view,layout),i=p.order.indexOf(id),j=i+offset;if(i<0||![-1,1].includes(offset))throw Error("Invalid layout move");if(j>=0&&j<p.order.length)[p.order[i],p.order[j]]=[p.order[j],p.order[i]];return p}
export function sectionPosition(view,layout){const p=validateSectionLayout(view,layout),out={};let row=1,col=1;for(const id of p.order){const s=p.items[id];if(!s.visible)continue;if(s.wide&&col===2){row++;col=1}out[id]={row,column:col,span:s.wide?2:1};if(s.wide||col===2){row++;col=1}else col++}return out}
export function readSectionLayout(view){try{const raw=localStorage.getItem("dashspec.fixture.section-layout.v1."+view);if(raw)return validateSectionLayout(view,JSON.parse(raw))}catch{}return defaultSectionLayout(view)}
export function writeSectionLayout(view,p){const valid=validateSectionLayout(view,p);localStorage.setItem("dashspec.fixture.section-layout.v1."+view,JSON.stringify(valid));return valid}

// Apply only registered blocks. Required safety notices and agent action controls stay outside the layout.
export function applyFormLayout(host,view){
 const p=readSectionLayout(view),pos=sectionPosition(view,p);host.classList.add("form-layout");
 for(const id of p.order){const node=host.querySelector(':scope > [data-form-widget="'+id+'"]');if(!node)continue;const item=p.items[id];node.classList.toggle("form-layout-hidden",!item.visible);node.style.order=String(p.order.indexOf(id)+1);node.style.gridColumn=item.wide?"1 / -1":"";node.style.maxHeight=item.height?item.height+"px":"";node.style.overflow=item.height?"auto":"";node.dataset.gridRow=pos[id]?.row??"";node.dataset.gridColumn=pos[id]?.column??""}
 bindSectionDrag(host,view,"data-form-widget",()=>applyFormLayout(host,view));
}

export function dropSection(view,layout,id,target){
 const p=validateSectionLayout(view,layout),a=p.order.indexOf(id),b=p.order.indexOf(target);
 if(a<0||b<0||!p.items[id].visible||!p.items[target].visible)throw Error("Invalid visible layout drop");
 if(a!==b){p.order.splice(a,1);p.order.splice(b,0,id)}return p;
}
export function sectionDragTarget(gesture,event,target){
 if(!gesture||gesture.pointerId!==event.pointerId||typeof target!=="string"||target===gesture.id||Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<6)return null;
 return target;
}
// One delegated handler per root; controls and nested clickable operations are excluded.
const bound=new WeakMap();
export function bindSectionDrag(root,view,attribute,apply){
 if(!root||!["data-form-widget","data-utility-widget"].includes(attribute))throw Error("Invalid layout root");
 const previous=bound.get(root);if(previous){previous.apply=apply;return}
 const binding={apply,gesture:null,target:null,suppress:false};bound.set(root,binding);
 const query="["+attribute+"]";
 const nodeAt=event=>{const n=document.elementFromPoint(event.clientX,event.clientY)?.closest(query);return n&&root.contains(n)&&!n.hidden&&!n.classList.contains("form-layout-hidden")?n:null};
 const clear=()=>{binding.gesture?.node.classList.remove("ctrl-dragging");binding.target?.classList.remove("ctrl-drop-target");binding.gesture=null;binding.target=null};
 root.addEventListener("pointerdown",e=>{
  binding.suppress=false;if(!e.ctrlKey||e.button!==0||binding.gesture||e.target.closest("button,input,select,textarea,a,label,summary,[contenteditable],.chart-fullscreen"))return;
  const n=e.target.closest(query);if(!n||!root.contains(n)||n.hidden||n.classList.contains("form-layout-hidden"))return;
  binding.gesture={id:n.getAttribute(attribute),node:n,pointerId:e.pointerId,x:e.clientX,y:e.clientY};
  n.classList.add("ctrl-dragging");root.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();
 });
 root.addEventListener("pointermove",e=>{const g=binding.gesture;if(!g||g.pointerId!==e.pointerId)return;const n=nodeAt(e);binding.target?.classList.remove("ctrl-drop-target");binding.target=sectionDragTarget(g,e,n?.getAttribute(attribute))?n:null;binding.target?.classList.add("ctrl-drop-target")});
 root.addEventListener("pointerup",e=>{const g=binding.gesture;if(!g||g.pointerId!==e.pointerId)return;const id=sectionDragTarget(g,e,nodeAt(e)?.getAttribute(attribute));clear();binding.suppress=true;e.preventDefault();e.stopPropagation();if(id){try{const p=dropSection(view,readSectionLayout(view),g.id,id);writeSectionLayout(view,p);binding.apply(p);root.dataset.layoutStatus="saved"}catch{root.dataset.layoutStatus="error"}}});
 root.addEventListener("pointercancel",clear);root.addEventListener("lostpointercapture",clear);
 root.addEventListener("click",e=>{if(binding.suppress){binding.suppress=false;e.preventDefault();e.stopImmediatePropagation()}},true);
}
