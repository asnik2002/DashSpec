// Fullscreen is local presentation only; CSS fallback works when browser denies Fullscreen API.
let active=null;
let resizeObserver=null;
function measure(panel){if(!panel.classList.contains("chart-expanded"))return;const plot=panel.querySelector(".utility-tree-scroll,.gantt-scroll,.report-plot,.heat-scroll,.rank-list,.table-wrap,canvas,.utility-columns,.utility-donut-layout");if(!plot)return;const bounds=panel.getBoundingClientRect(),rect=plot.getBoundingClientRect();let footer=0;for(let n=plot;n&&n!==panel;n=n.parentElement)for(let sibling=n.nextElementSibling;sibling;sibling=sibling.nextElementSibling){const style=getComputedStyle(sibling);if(style.position!=="absolute"&&style.position!=="fixed"&&style.display!=="none")footer+=sibling.getBoundingClientRect().height+4}const height=Math.max(100,Math.floor(bounds.bottom-rect.top-footer-24));panel.style.setProperty("--fullscreen-plot-height",height+"px")}
function stopMeasure(panel){resizeObserver?.disconnect();resizeObserver=null;window.removeEventListener("resize",onResize);panel.style.removeProperty("--fullscreen-plot-height")}
function onResize(){if(active?.isConnected)measure(active)}
function startMeasure(panel){window.addEventListener("resize",onResize);requestAnimationFrame(()=>{if(active!==panel)return;measure(panel);if(typeof ResizeObserver!=="undefined"){resizeObserver=new ResizeObserver(()=>measure(panel));resizeObserver.observe(panel)}})}
export function chartFullscreenActive(){return Boolean(active?.isConnected)}
function restore(panel,button){stopMeasure(panel);panel.classList.remove("chart-expanded");button.setAttribute("aria-pressed","false");active=null;panel.dispatchEvent(new Event("dashspec-fullscreen"));button.focus?.()}
export function addFullscreenButton(panel,lang,host=panel){
 if(host.querySelector?.(".chart-fullscreen"))return;
 const b=document.createElement("button");b.type="button";b.className="chart-fullscreen";b.textContent="⛶";b.title=lang==="en"?"Full screen / restore (Esc)":"На весь экран / восстановить (Esc)";b.setAttribute("aria-label",b.title);b.setAttribute("aria-pressed","false");
 async function close(){if(document.fullscreenElement===panel){try{await document.exitFullscreen()}catch{}}restore(panel,b);detach()}
 b.onclick=async()=>{if(panel.classList.contains("chart-expanded")){await close();return}if(active?.isConnected)return;active=panel;panel.classList.add("chart-expanded");startMeasure(panel);b.setAttribute("aria-pressed","true");panel.dispatchEvent(new Event("dashspec-fullscreen"));try{if(panel.requestFullscreen)await panel.requestFullscreen()}catch{/* fixed viewport fallback */}};
 const onKey=e=>{if(e.key==="Escape"&&active===panel)close()};
 const onChange=()=>{if(document.fullscreenElement===panel){panel.dataset.nativeFullscreen="true";requestAnimationFrame(()=>measure(panel))}else if(active===panel&&panel.dataset.nativeFullscreen==="true"){delete panel.dataset.nativeFullscreen;restore(panel,b);detach()}};
 const detach=()=>{document.removeEventListener?.("keydown",onKey);document.removeEventListener?.("fullscreenchange",onChange)};
 const click=b.onclick;b.onclick=async()=>{if(active===panel){await click();detach()}else{document.addEventListener?.("keydown",onKey);document.addEventListener?.("fullscreenchange",onChange);await click();if(active!==panel)detach()}};
 host.append(b);
}
