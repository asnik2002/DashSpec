const dayValid=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function normalizeDateRange(from,to,changed){
  if(!["from","to"].includes(changed))throw Error("Unknown date input");
  // Empty/incomplete input is not auto-filled; existing filter validation reports it.
  if(dayValid(from)&&dayValid(to)&&from>to)return changed==="from"?{from,to:from}:{from:to,to};
  return {from,to};
}
export function matchesColumn(value,query){return String(value??"").toLocaleLowerCase().includes(String(query??"").trim().toLocaleLowerCase())}
const make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
const button=(text,action)=>{const b=make("button",text);b.type="button";b.title=text;b.onclick=action;return b};
const langText=(lang,ru,en)=>lang==="en"?en:ru;
export function installButtonTips(root,lang){
  for(const b of root.querySelectorAll("button")){
    if(!b.title||b.dataset.autoTip==="true"){
      b.title=b.getAttribute("aria-label")||({prev:langText(lang,"Предыдущая страница","Previous page"),next:langText(lang,"Следующая страница","Next page")})[b.id]||b.textContent.trim()||langText(lang,"Выполнить действие","Perform action");
      b.dataset.autoTip="true";
    }
  }
}
export function openDimensionFilter(anchor,lang,column,options,current,apply){
  const parent=anchor.closest("h2")?.parentElement??anchor.parentElement,old=parent.querySelector(":scope > .filter-pop");if(old){old.remove();return}
  const box=make("div");box.className="filter-pop";const label=make("label",langText(lang,"Поиск: ","Search: ")+column),input=make("input");
  input.type="search";input.maxLength=200;input.placeholder=column;label.append(input);
  const list=make("select"),update=()=>{const matched=options.filter(o=>matchesColumn(o.label,input.value));list.replaceChildren(...matched.map(o=>{const item=make("option",o.label);item.value=o.value;return item}));if(matched.some(o=>o.value===current))list.value=current;ok.disabled=!matched.length};
  const ok=button(langText(lang,"Применить","Apply"),()=>{if(!ok.disabled){box.remove();apply(list.value)}});
  const clear=button(langText(lang,"Все","All"),()=>{box.remove();apply("")});
  const close=button(langText(lang,"Закрыть","Close"),()=>box.remove());
  const actions=make("div");actions.className="pair";actions.append(ok,clear,close);box.append(label,list,actions);const heading=anchor.closest("h2");if(heading&&heading.parentElement===parent)heading.after(box);else parent.append(box);input.oninput=update;input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();ok.click()}else if(e.key==="Escape")box.remove()};update();input.focus();
}
// All currently displayed rows of each table, AND across columns; not a hidden global data query.
// Table state is separate by view and table index. Rebuilt tables receive the same predicates.
const columnState=new Map();
export function resetColumnFilters(){for(const state of columnState.values())state.clear()}
export function resetTableColumnFilterScope(view,scope){columnState.delete(view+":"+scope)}
export function hasTableRecordFilter(view,index){return (columnState.get(view+":"+index)?.size??0)>0}
export function tableRecordFilters(view,index){return [...(columnState.get(view+":"+index)??[])]}
export function tableRecordMatches(view,index,values){return ![...(columnState.get(view+":"+index)??[])].some(([i,q])=>!matchesColumn(values[i],q))}
export function installTableFilters(root,lang,view,onChange=null){
  const tables=[...root.querySelectorAll("table")].filter(t=>!t.closest("[hidden]")&&t.dataset.sourceTable!=="true");
  tables.forEach((table,index)=>{
    const scope=table.dataset.filterScope??index,fullFilter=typeof onChange==="function"&&["records","comparison","catalog"].includes(scope)?onChange:typeof onChange?.[scope]==="function"?onChange[scope]:null;
    const key=view+":"+scope,headers=[...table.querySelectorAll("thead tr:first-child th")],body=table.tBodies[0];if(!body||!headers.length)return;
    if(!columnState.has(key)){if(columnState.size>=128)columnState.delete(columnState.keys().next().value);columnState.set(key,new Map())}const state=columnState.get(key);
    for(const [i,th] of headers.entries())if(th.dataset.noColumnFilter==="true"||(String(scope).startsWith("date-matrix:")&&i>0))state.delete(i);
    const apply=()=>{for(const row of body.rows){row.hidden=[...state].some(([i,q])=>!matchesColumn(row.cells[i]?.textContent,q))}for(const [i,th] of headers.entries()){const b=th.querySelector(".column-filter-button");if(b)b.dataset.filtered=String(Boolean(state.get(i)))}};
    headers.forEach((th,i)=>{
      if(th.dataset.noColumnFilter==="true"||(String(scope).startsWith("date-matrix:")&&i>0))return;
      if(th.querySelector(".column-filter-button"))return;
      const caption=th.textContent.trim();if(scope==="records"&&i===6)return;const b=button(caption,()=>{const old=th.querySelector(".filter-pop");if(old){old.remove();return}
        const box=make("div"),input=make("input");box.className="filter-pop";input.type="search";input.maxLength=200;input.value=state.get(i)??"";input.setAttribute("aria-label",caption);
        const ok=button(langText(lang,"Применить","Apply"),()=>{if(input.value.trim())state.set(i,input.value.trim());else state.delete(i);box.remove();apply();fullFilter?.()});
        const clear=button(langText(lang,"Очистить","Clear"),()=>{state.delete(i);box.remove();apply();fullFilter?.()});
        box.append(make("small",fullFilter?langText(lang,"По всем строкам текущего отчёта","All rows in current report"):langText(lang,"По показанным строкам","Displayed rows")),input,ok,clear);th.append(box);
        input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();ok.click()}else if(e.key==="Escape")box.remove()};input.focus();
      });b.className="column-filter-button";b.title=langText(lang,"Фильтр столбца: ","Filter column: ")+caption;th.replaceChildren(b);
    });apply()
  })
}
// Pointer gesture gate shared by code and unit tests. Ctrl must remain held until release.
export function ctrlDropTarget(gesture,event,target){
  if(!gesture||event.pointerId!==gesture.pointerId||!event.ctrlKey||!target||target===gesture.widget||Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<6)return null;
  return target;
}
