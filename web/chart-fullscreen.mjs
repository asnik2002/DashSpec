// One fullscreen session owns all listeners and observers.
let active=null;
export function fullscreenPlotHeight(bottom,top,footer=0){return Math.max(100,Math.floor(bottom-top-footer-24))}
function measure(session){
 const {panel}=session;if(active!==session||!panel.isConnected)return;
 const plot=panel.querySelector(".utility-tree-scroll,.gantt-scroll,.report-plot,.heat-scroll,.rank-list,.table-wrap,.utility-columns,.utility-donut-layout,.concurrent-user-plot,canvas");if(!plot)return;
 const bounds=panel.getBoundingClientRect(),rect=plot.getBoundingClientRect();let footer=0;
 for(let n=plot;n&&n!==panel;n=n.parentElement)for(let sibling=n.nextElementSibling;sibling;sibling=sibling.nextElementSibling){const style=getComputedStyle(sibling);if(!sibling.hidden&&style.position!=="absolute"&&style.position!=="fixed"&&style.display!=="none")footer+=sibling.getBoundingClientRect().height+4}
 const value=fullscreenPlotHeight(bounds.bottom,rect.top+panel.scrollTop,footer)+"px";
 if(panel.style.getPropertyValue("--fullscreen-plot-height")!==value)panel.style.setProperty("--fullscreen-plot-height",value);
}
function restore(session){
 if(active!==session)return;active=null;
 const {panel,button}=session;session.resize?.disconnect();session.mutation?.disconnect();cancelAnimationFrame(session.frame);
 window.removeEventListener("resize",session.schedule);document.removeEventListener("keydown",session.key);document.removeEventListener("fullscreenchange",session.change);
 panel.style.removeProperty("--fullscreen-plot-height");panel.classList.remove("chart-expanded");delete panel.dataset.nativeFullscreen;button.setAttribute("aria-pressed","false");panel.dispatchEvent(new Event("dashspec-fullscreen"));if(button.isConnected)button.focus?.();
}
async function close(session){if(active!==session)return;if(document.fullscreenElement===session.panel){try{await document.exitFullscreen()}catch{}}restore(session)}
export function chartFullscreenActive(){if(active&&!active.panel.isConnected)restore(active);return Boolean(active)}
export function addFullscreenButton(panel,lang,host=panel){
 if(host.querySelector?.(".chart-fullscreen"))return;
 const b=document.createElement("button");b.type="button";b.className="chart-fullscreen";b.textContent="⛶";b.title=lang==="en"?"Full screen / restore (Esc)":"На весь экран / восстановить (Esc)";b.setAttribute("aria-label",b.title);b.setAttribute("aria-pressed","false");
 b.onclick=async()=>{
 if(chartFullscreenActive()){if(active.panel===panel)await close(active);return}
 const session={panel,button:b,frame:0,native:false};active=session;
 session.schedule=()=>{cancelAnimationFrame(session.frame);session.frame=requestAnimationFrame(()=>measure(session))};
 session.key=e=>{if(e.key==="Escape")close(session)};
 session.change=()=>{if(active!==session)return;if(document.fullscreenElement===panel){session.native=true;panel.dataset.nativeFullscreen="true";session.schedule()}else if(session.native)restore(session)};
 window.addEventListener("resize",session.schedule);document.addEventListener("keydown",session.key);document.addEventListener("fullscreenchange",session.change);
 panel.classList.add("chart-expanded");b.setAttribute("aria-pressed","true");panel.dispatchEvent(new Event("dashspec-fullscreen"));session.schedule();
 if(typeof ResizeObserver!=="undefined"){session.resize=new ResizeObserver(session.schedule);session.resize.observe(panel)}
 if(typeof MutationObserver!=="undefined"){session.mutation=new MutationObserver(()=>{if(!panel.isConnected)restore(session)});session.mutation.observe(document.body,{childList:true,subtree:true})}
 try{if(panel.requestFullscreen){await panel.requestFullscreen();if(active!==session&&document.fullscreenElement===panel)await document.exitFullscreen()}}catch{/* CSS fallback */}
 };host.append(b);
}
