// Prepared models are immutable snapshots. Cache just the last selection, not the dataset history.
export function createGanttSelectionCache(compute){
 let model=null,from=null,to=null,result=null;
 const clear=()=>{model=null;from=null;to=null;result=null};
 return {clear,get(snapshot,selection){
  if(!selection){clear();return null}
  if(model===snapshot&&from===selection.from&&to===selection.to)return result;
  const value=compute(snapshot,selection.from,selection.to);
  model=snapshot;from=selection.from;to=selection.to;result=value;return value;
 }};
}
// One grid-level update; CSS paints the same clipped interval in every visible track.
export function applyGanttSelection(grid,selection,origin,span){
 const a=selection?Math.max(origin,selection.from):origin,b=selection?Math.min(origin+span,selection.to):origin;
 const visible=b>a;
 grid.classList.toggle("gantt-has-selection",visible);
 if(visible){grid.style.setProperty("--gantt-selection-left",((a-origin)/span*100)+"%");grid.style.setProperty("--gantt-selection-width",((b-a)/span*100)+"%")}
 else{grid.style.removeProperty("--gantt-selection-left");grid.style.removeProperty("--gantt-selection-width")}
}
