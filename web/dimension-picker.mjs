import {createDimensionSearchIndex,dimensionValues,compactDimension,selectDimension,selectedDimension,scopeAvailable} from "./dimension-filters.mjs";
const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node};
const PAGE=100;
export function attachDimensionPicker(select,caption,language,onApply){
 select.multiple=true;select.hidden=true;
 const box=el("details"),summary=el("summary"),panel=el("div"),search=el("input"),actions=el("div"),list=el("div"),nav=el("div"),info=el("span"),prev=el("button"),next=el("button"),all=el("button"),clear=el("button"),exclude=el("button"),apply=el("button");
 box.className="dimension-picker";panel.className="dimension-menu";actions.className="dimension-actions";list.className="dimension-list";nav.className="dimension-actions";
 search.type="search";search.className="dimension-search";search.maxLength=200;
 for(const button of [all,clear,exclude,apply,prev,next])button.type="button";
 let draft=new Set(),page=0,lang=language,lastSelection="",catalogue=null;
 const L=(ru,en)=>lang==="ru"?ru:en;
 const options=()=>[...select.options].filter(o=>o.value);
 const rebuild=()=>{catalogue=createDimensionSearchIndex(options());};
 const matching=()=>{if(!catalogue)rebuild();return catalogue.search(search.value)};
 function updateSummary(){const chosen=dimensionValues(selectedDimension(select));summary.textContent=chosen.length===1?chosen[0]:chosen.length?L("Выбрано: ","Selected: ")+chosen.length:L("Все","All");summary.title=chosen.join(", ");summary.setAttribute("aria-label",caption+" · "+summary.textContent)}
 function draw(){
  const found=matching();
  page=Math.max(0,Math.min(page,Math.ceil(found.length/PAGE)-1));list.replaceChildren();
  for(const o of found.slice(page*PAGE,(page+1)*PAGE)){
   const label=el("label"),check=el("input");check.type="checkbox";check.checked=draft.has(o.value);label.append(check,el("span",o.text));
   check.onchange=()=>{if(check.checked)draft.add(o.value);else draft.delete(o.value);updateInfo(found.length)};list.append(label);
  }
  prev.disabled=page===0;next.disabled=(page+1)*PAGE>=found.length;all.disabled=!found.length;
  updateInfo(found.length);
 }
 function updateInfo(found){info.textContent=L("Выбрано: ","Selected: ")+draft.size+" · "+L("Найдено: ","Found: ")+found+" · "+(page+1)+"/"+Math.max(1,Math.ceil(found/PAGE))}
 function refresh(newLang=lang,optionsChanged=false){
  if(optionsChanged)catalogue=null;
  lang=newLang;search.placeholder=L("Поиск…","Search…");search.setAttribute("aria-label",search.placeholder+" "+caption);
  all.textContent=L("Выбрать найденные","Select matches");clear.textContent=L("Очистить","Clear");exclude.textContent=L("Исключить отмеченные","Exclude checked");apply.textContent=L("Применить","Apply");prev.textContent="‹";next.textContent="›";prev.setAttribute("aria-label",L("Предыдущая страница","Previous page"));next.setAttribute("aria-label",L("Следующая страница","Next page"));updateSummary();
  if(box.open){const selected=JSON.stringify(selectedDimension(select));if(selected!==lastSelection){draft=new Set(dimensionValues(selectedDimension(select)));lastSelection=selected}draw()}
 }
 box.ontoggle=()=>{if(box.open){rebuild();draft=new Set(dimensionValues(selectedDimension(select)));lastSelection=JSON.stringify(selectedDimension(select));page=0;draw();search.focus()}else catalogue=null};
 search.oninput=()=>{page=0;draw()};prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};
 all.onclick=()=>{for(const o of matching())draft.add(o.value);draw()};
 clear.onclick=()=>{draft.clear();draw()};
 exclude.onclick=()=>{const remaining=options().filter(o=>!draft.has(o.value)).map(o=>o.value);if(!remaining.length){info.textContent=L("Нельзя исключить все: пустой выбор означает «Все».","Cannot exclude all: empty selection means All.");return}draft=new Set(remaining);draw()};

 apply.onclick=()=>{if(draft.size>10000){info.textContent=L("Не более 10 000 значений","Maximum 10,000 values");return}if(!scopeAvailable(select,[...draft])){info.textContent=L("Список изменился. Откройте фильтр заново.","Options changed. Reopen the filter.");return}selectDimension(select,compactDimension([...draft]));box.open=false;updateSummary();onApply()};
 box.onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();box.open=false;summary.focus()}else if(e.key==="Enter"&&e.target===search){e.preventDefault();all.click()}};
 actions.append(all,clear,exclude,apply);nav.append(prev,info,next);panel.append(search,actions,list,nav);box.append(summary,panel);select.after(box);refresh();return {refresh,box};
}
