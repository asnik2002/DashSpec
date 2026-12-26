// Fullscreen is local presentation only; CSS fallback works when browser denies Fullscreen API.
let active=null;
export function chartFullscreenActive(){return Boolean(active?.isConnected)}
function restore(panel,button){panel.classList.remove("chart-expanded");button.setAttribute("aria-pressed","false");active=null;panel.dispatchEvent(new Event("dashspec-fullscreen"));button.focus?.()}
export function addFullscreenButton(panel,lang,host=panel){
 if(host.querySelector?.(".chart-fullscreen"))return;
 const b=document.createElement("button");b.type="button";b.className="chart-fullscreen";b.textContent="⛶";b.title=lang==="en"?"Full screen / restore (Esc)":"На весь экран / восстановить (Esc)";b.setAttribute("aria-label",b.title);b.setAttribute("aria-pressed","false");
 async function close(){if(document.fullscreenElement===panel){try{await document.exitFullscreen()}catch{}}restore(panel,b);detach()}
 b.onclick=async()=>{if(panel.classList.contains("chart-expanded")){await close();return}if(active?.isConnected)return;active=panel;panel.classList.add("chart-expanded");b.setAttribute("aria-pressed","true");panel.dispatchEvent(new Event("dashspec-fullscreen"));try{if(panel.requestFullscreen)await panel.requestFullscreen()}catch{/* fixed viewport fallback */}};
 const onKey=e=>{if(e.key==="Escape"&&active===panel)close()};
 const onChange=()=>{if(document.fullscreenElement===panel)panel.dataset.nativeFullscreen="true";else if(active===panel&&panel.dataset.nativeFullscreen==="true"){delete panel.dataset.nativeFullscreen;restore(panel,b);detach()}};
 const detach=()=>{document.removeEventListener?.("keydown",onKey);document.removeEventListener?.("fullscreenchange",onChange)};
 const click=b.onclick;b.onclick=async()=>{if(active===panel){await click();detach()}else{document.addEventListener?.("keydown",onKey);document.addEventListener?.("fullscreenchange",onChange);await click();if(active!==panel)detach()}};
 host.append(b);
}
