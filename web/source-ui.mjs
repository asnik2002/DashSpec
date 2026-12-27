import {bindSectionDrag,applyFormLayout,defaultSectionLayout,validateSectionLayout,sectionPosition,moveSection,readSectionLayout,writeSectionLayout} from "./section-layout.mjs";
import {addFullscreenButton} from "./chart-fullscreen.mjs";
import {defaultSourceProfile,encodeSourceProfile,decodeSourceProfile,exportSourceCsv} from "./source-profile.mjs";
import {defaultExecutiveConfig,executivePresentation,validateExecutiveConfig} from "./executive-settings.mjs";
// Original, local read-only tables and reports; fixture only. No requests or external assets.
import {dataTables,selectSourceRows,tablePage,utilitySummary,executiveSummary} from "./source-data.mjs";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const button=(label,action)=>{const b=el("button",label);b.type="button";if(label)b.title=label;b.onclick=action;return b};
const text=(lang,ru,en)=>lang==="en"?en:ru;
const format=(v,lang)=>v===null||v===undefined?"—":typeof v==="number"?v.toLocaleString(lang==="en"?"en-US":"ru-RU",{maximumFractionDigits:2}):typeof v==="boolean"?String(v):String(v);
const tableStates=new Map();
const profileKey=id=>"dashspec.fixture.source-table.v1."+id;
const asState=p=>({...p,page:0,visible:new Set(p.visible)});
function getState(id,key){if(!tableStates.has(id)){let p=defaultSourceProfile(key);try{const raw=localStorage.getItem(profileKey(id));if(raw)p=decodeSourceProfile(key,raw)}catch{}tableStates.set(id,asState(p))}return tableStates.get(id)}
const toProfile=state=>({visible:[...state.visible],size:state.size,query:state.query,sort:state.sort});
let selectedTable="processes",utilityFilters={};
export function resetSourceControls(){tableStates.clear();for(const key of Object.keys(dataTables))tableStates.set("sources:"+key,asState(defaultSourceProfile(key)));tableStates.set("utilities:utilities",asState(defaultSourceProfile("utilities")));tableStates.set("utility-raw:utilities",asState(defaultSourceProfile("utilities")));utilityFilters={};selectedTable="processes"}
function renderTable(host,rows,key,lang,namespace,exportCsv){
 const def=dataTables[key],state=getState(namespace+":"+key,key),L=(ru,en)=>text(lang,ru,en),title=c=>c[lang==="en"?"en":"ru"];
 const bar=el("div",undefined,"source-toolbar"),count=el("strong"),size=el("select"),clear=button(L("Сброс колонок и поиска","Reset columns and search"),()=>{tableStates.set(namespace+":"+key,asState(defaultSourceProfile(key)));host.replaceChildren();renderTable(host,rows,key,lang,namespace,exportCsv)});
 for(const n of [25,50,100,200]){const opt=el("option",String(n));opt.value=n;size.append(opt)}size.value=state.size;
 const sizeLabel=el("label",L("Строк на странице","Rows per page"));sizeLabel.append(size);
 const choices=el("details",undefined,"source-column-menu"),summary=el("summary",L("Столбцы","Columns")+" · "+state.visible.size+"/"+def.columns.length);choices.append(summary);
 const list=el("div",undefined,"source-column-list");
 for(const c of def.columns){const label=el("label",title(c)),i=el("input");i.type="checkbox";i.checked=state.visible.has(c.key);i.onchange=()=>{if(i.checked)state.visible.add(c.key);else if(state.visible.size>1){state.visible.delete(c.key);delete state.query[c.key]}else{i.checked=true;return}if(!state.visible.has(state.sort.key))state.sort={key:[...state.visible][0],direction:1};state.page=0;host.replaceChildren();renderTable(host,rows,key,lang,namespace,exportCsv)};label.prepend(i);list.append(label)}choices.append(list);
 const message=el("span");message.setAttribute("role","status");
 const save=button(L("Сохранить вид таблицы","Save table view"),()=>{try{localStorage.setItem(profileKey(namespace+":"+key),encodeSourceProfile(key,toProfile(state)));message.textContent=L("Сохранено локально (демо)","Saved locally (fixture)")}catch(e){message.textContent=e.message}});
 const restore=button(L("Загрузить сохранённый вид","Load saved view"),()=>{try{const raw=localStorage.getItem(profileKey(namespace+":"+key));if(!raw)throw Error(L("Нет сохранённого вида","No saved view"));tableStates.set(namespace+":"+key,asState(decodeSourceProfile(key,raw)));host.replaceChildren();renderTable(host,rows,key,lang,namespace,exportCsv)}catch(e){message.textContent=e.message}});
 const csv=button(L("CSV: все найденные строки","CSV: all matching rows"),()=>{try{const url=URL.createObjectURL(new Blob([exportCsv(toProfile(state))],{type:"text/csv;charset=utf-8"})),a=el("a");a.href=url;a.download="DashSpec_fixture_"+key+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){message.textContent=e.message}});csv.disabled=!exportCsv||def.unavailable;
 bar.append(count,sizeLabel,choices,clear,save,restore,csv,message);host.append(bar);
 const wrap=el("div",undefined,"table-wrap source-table-wrap"),table=el("table",undefined,"source-table");table.dataset.sourceTable="true";table.setAttribute("aria-label",def[lang==="en"?"en":"ru"]);
 const head=el("thead"),hr=el("tr"),fr=el("tr"),body=el("tbody"),visible=[...state.visible].map(key=>def.columns.find(c=>c.key===key)),buttons=[];
 for(const c of visible){
  const th=el("th"),b=button(title(c),()=>{state.sort={key:c.key,direction:state.sort.key===c.key?-state.sort.direction:1};state.page=0;draw()});b.title=L("Сортировать: ","Sort: ")+title(c);th.append(b);hr.append(th);buttons.push([c,b,th]);
  const ft=el("th"),i=el("input");i.type="search";i.maxLength=200;i.value=state.query[c.key]??"";i.placeholder=L("Фильтр","Filter");i.setAttribute("aria-label",L("Фильтр: ","Filter: ")+title(c));i.oninput=()=>{state.query[c.key]=i.value;state.page=0;draw()};ft.append(i);fr.append(ft)
 }
 head.append(hr,fr);table.append(head,body);wrap.append(table);host.append(wrap);
 const pager=el("div",undefined,"pager"),first=button("«",()=>{state.page=0;draw()}),prev=button("‹",()=>{state.page--;draw()}),label=el("span"),next=button("›",()=>{state.page++;draw()}),last=button("»",()=>{state.page=endPage;draw()});let endPage=0;
 for(const [b,label] of [[first,L("Первая страница","First page")],[prev,L("Предыдущая страница","Previous page")],[next,L("Следующая страница","Next page")],[last,L("Последняя страница","Last page")]]){b.title=label;b.setAttribute("aria-label",label)}
 pager.append(first,prev,label,next,last);host.append(pager);
 function draw(){
  const p=tablePage(rows,def.columns,state.query,state.sort,Math.max(0,state.page),state.size);state.page=p.page;endPage=p.last;
  count.textContent=L("Найдено: ","Matched: ")+format(p.total,lang)+" / "+format(rows.length,lang);
  label.textContent=(p.page+1)+" / "+(p.last+1);first.disabled=prev.disabled=p.page===0;next.disabled=last.disabled=p.page===p.last;
  for(const [c,b,th] of buttons){const active=c.key===state.sort.key;b.textContent=title(c)+(active?(state.sort.direction===1?" ↑":" ↓"):"");th.setAttribute("aria-sort",active?(state.sort.direction===1?"ascending":"descending"):"none")}
  body.replaceChildren(...p.rows.map(r=>{const tr=el("tr");for(const c of visible){const v=format(r[c.key],lang),td=el("td",v);td.title=v;tr.append(td)}return tr}));
  if(!p.rows.length){const tr=el("tr"),td=el("td",L("Нет записей","No records"));td.colSpan=visible.length;tr.append(td);body.append(tr)}
 }
 size.onchange=()=>{state.size=Number(size.value);state.page=0;draw()};draw();
}
export function renderSourcePreferences(host,view,lang,onApply){
 const L=(ru,en)=>text(lang,ru,en),namespace=view==="sources"?"sources":view==="utilitySources"?"utility-raw":"utilities";
 const keys=view==="sources"?Object.keys(dataTables).filter(k=>k!=="utilities"):["utilities"],choose=el("select");
 for(const key of keys){const opt=el("option",dataTables[key][lang==="en"?"en":"ru"]);opt.value=key;choose.append(opt)}
 choose.value=view==="sources"?selectedTable:"utilities";const field=el("div",undefined,"settings-controls");host.append(el("h4",L("Настройки таблицы","Table settings")),choose,field);
 function draw(){field.replaceChildren();const key=choose.value,state=getState(namespace+":"+key,key),draft=toProfile(state),cols=dataTables[key].columns;
  const label=(s,input)=>{const l=el("label",s);l.append(input);field.append(l)};
  const size=el("select");for(const n of [25,50,100,200]){const o=el("option",String(n));o.value=n;size.append(o)}size.value=draft.size;size.onchange=()=>draft.size=Number(size.value);label(L("Строк на странице","Rows per page"),size);
  const sort=el("select"),direction=el("select");for(const v of [1,-1]){const o=el("option",v===1?L("По возрастанию","Ascending"):L("По убыванию","Descending"));o.value=v;direction.append(o)}direction.value=draft.sort.direction;direction.onchange=()=>draft.sort.direction=Number(direction.value);
  function sorts(){sort.replaceChildren(...cols.filter(c=>draft.visible.includes(c.key)).map(c=>{const o=el("option",c[lang==="en"?"en":"ru"]);o.value=c.key;return o}));if(!draft.visible.includes(draft.sort.key))draft.sort.key=draft.visible[0];sort.value=draft.sort.key}sorts();sort.onchange=()=>draft.sort.key=sort.value;label(L("Сортировка","Sort"),sort);label(L("Направление","Direction"),direction);
  for(const c of cols){const wrap=el("div",undefined,"report-toolbar"),i=el("input");i.type="checkbox";i.checked=draft.visible.includes(c.key);const cap=el("label",c[lang==="en"?"en":"ru"]);cap.prepend(i);const q=el("input");q.type="search";q.maxLength=200;q.placeholder=L("Фильтр","Filter");q.value=draft.query[c.key]??"";q.disabled=!i.checked;
    i.onchange=()=>{if(i.checked)draft.visible.push(c.key);else if(draft.visible.length>1){draft.visible=draft.visible.filter(k=>k!==c.key);delete draft.query[c.key];q.value=""}else{i.checked=true;return}q.disabled=!i.checked;sorts()};q.onchange=()=>{if(i.checked){if(q.value)draft.query[c.key]=q.value;else delete draft.query[c.key]}};wrap.append(cap,q);field.append(wrap)}
  const status=el("p");status.setAttribute("role","status");const apply=button(L("Сохранить настройки таблицы","Save table settings"),()=>{try{const raw=encodeSourceProfile(key,draft);localStorage.setItem(profileKey(namespace+":"+key),raw);tableStates.set(namespace+":"+key,asState(decodeSourceProfile(key,raw)));if(view==="sources")selectedTable=key;onApply();status.textContent=L("Сохранено локально","Saved locally")}catch(e){status.textContent=e.message}});
  const reset=button(L("Сбросить настройки таблицы","Reset table settings"),()=>{try{const p=defaultSourceProfile(key),raw=encodeSourceProfile(key,p);localStorage.setItem(profileKey(namespace+":"+key),raw);tableStates.set(namespace+":"+key,asState(p));onApply();draw()}catch(e){status.textContent=e.message}});field.append(apply,reset,status);
 }choose.onchange=draw;draw();
}
export function renderUtilityLayoutSettings(host,view,lang,onApply){
 const L=(ru,en)=>text(lang,ru,en),title={kpis:L("Показатели","KPIs"),location:L("Локации","Locations"),project:L("Проекты","Projects"),utility:L("Утилиты","Utilities"),product:L("ПО","Software"),user:L("Пользователи","Users"),hour:L("Часы","Hours"),heat:L("Тепловая карта","Heatmap"),table:L("Таблица","Table"),tabs:L("Вкладки","Tabs"),charts:L("График и редактор","Chart and editor"),preview:L("Предпросмотр","Preview"),policy:L("Политика","Policy"),programs:L("Список ПО","Software list")};
 let draft=readSectionLayout(view);const field=el("div",undefined,"report-config-grid"),status=el("p");status.setAttribute("role","status");host.append(el("h4",L("Расположение элементов формы","Form element layout")),field,status);
 const draw=()=>{field.replaceChildren();const positions=sectionPosition(view,draft);for(const id of draft.order){const card=el("fieldset",undefined,"report-config-card");card.append(el("legend",title[id]));const pos=positions[id];card.append(el("small",pos?L("Строка / столбец / ширина: ","Row / column / span: ")+pos.row+" / "+pos.column+" / "+pos.span:L("Скрыто","Hidden")));
 for(const [key,caption] of [["visible",L("Показывать","Visible")],["wide",L("На всю ширину","Full width")]]){const input=el("input");input.type="checkbox";input.checked=draft.items[id][key];const label=el("label",caption);label.prepend(input);input.onchange=()=>{const next=structuredClone(draft);next.items[id][key]=input.checked;try{draft=validateSectionLayout(view,next);draw()}catch(e){status.textContent=e.message;input.checked=draft.items[id][key]}};card.append(label)}
 const label=el("label",L("Высота px (0 = автоматически)","Height px (0 = auto)")),n=el("input");n.type="number";n.min=0;n.max=720;n.step=20;n.value=draft.items[id].height;n.onchange=()=>{const next=structuredClone(draft);next.items[id].height=Number(n.value);try{draft=validateSectionLayout(view,next)}catch(e){status.textContent=e.message;n.value=draft.items[id].height}};label.append(n);card.append(label);
 const actions=el("div",undefined,"report-toolbar");for(const [delta,caption] of [[-1,L("Выше","Up")],[1,L("Ниже","Down")]]){const b=button(caption,()=>{draft=moveSection(view,draft,id,delta);draw()});b.disabled=draft.order.indexOf(id)+delta<0||draft.order.indexOf(id)+delta>=draft.order.length;actions.append(b)}card.append(actions);field.append(card)}
 };
 host.append(button(L("Сохранить расположение","Save layout"),()=>{try{writeSectionLayout(view,draft);onApply();status.textContent=L("Сохранено локально","Saved locally")}catch(e){status.textContent=e.message}}),button(L("Сбросить расположение","Reset layout"),()=>{try{draft=writeSectionLayout(view,defaultSectionLayout(view));draw();onApply()}catch(e){status.textContent=e.message}}));draw();
}
function applyUtilityLayout(host,mode){
 const view=mode==="raw"?"utilitySources":mode==="analytics"?"utilityAnalytics":"utilities",p=readSectionLayout(view),grid=el("div",undefined,"utility-custom-grid"),positions=sectionPosition(view,p);
 for(const id of p.order){const node=host.querySelector('[data-utility-widget="'+id+'"]');if(!node)continue;const s=p.items[id];node.hidden=!s.visible;node.style.gridColumn=s.wide?"1 / -1":"";if(s.height){node.style.minHeight=s.height+"px";node.style.maxHeight=s.height+"px";node.style.overflow="auto"}if(positions[id]){node.dataset.gridRow=positions[id].row;node.dataset.gridColumn=positions[id].column}grid.append(node)}
 host.append(grid);
 bindSectionDrag(grid,view,"data-utility-widget",next=>{
  const pos=sectionPosition(view,next);
  for(const id of next.order){const widget=grid.querySelector('[data-utility-widget="'+id+'"]');if(!widget)continue;grid.append(widget);if(pos[id]){widget.dataset.gridRow=pos[id].row;widget.dataset.gridColumn=pos[id].column}}
 });
}
export function renderSourceData(host,source,report,f,lang){
 const L=(ru,en)=>text(lang,ru,en);host.replaceChildren();
 const nav=el("div",undefined,"source-tabs");for(const [key,def] of Object.entries(dataTables).filter(([k])=>k!=="utilities")){
  const b=button(def[lang==="en"?"en":"ru"],()=>{selectedTable=key;renderSourceData(host,source,report,f,lang)});b.classList.toggle("active",selectedTable===key);b.setAttribute("aria-pressed",String(selectedTable===key));nav.append(b)
 }
 nav.dataset.formWidget="tabs";host.append(nav);const def=dataTables[selectedTable],section=el("article",undefined,"panel source-panel");section.dataset.formWidget="table";
 section.append(el("h2",def[lang==="en"?"en":"ru"]));
 section.append(el("p",def.unavailable?L("Сервер не подключён. Показана только ожидаемая структура; журнал не имитируется.","Server is not connected. Expected fields only; logs not simulated."):def.reference?L("Справочник · синтетический снимок, фильтр периода не применяется. Ёмкость лицензий синтетическая (DEMO), не подтверждённые права.","Reference · synthetic snapshot, date filter does not apply. License capacity is synthetic (DEMO), not verified entitlements."):def.channel?L("Нормализованные демонстрационные наблюдения выбранного источника, не сырые события лицензирования. Каналы разделены.","Normalized demo observations of the selected source, not raw license events. Channels are separate."):L("Все строки выбранного периода и области. Сортировка и поиск по каждому столбцу работают до разбивки на страницы. Все значения — синтетические.","All rows in the selected period and scope. Per-column search and sort apply before pagination. All values synthetic.")));
 const table=el("div");section.append(table);host.append(section);
 const key=selectedTable;renderTable(table,selectSourceRows(source,report,key,f),key,lang,"sources",profile=>exportSourceCsv(source,report,key,f,{},profile));applyFormLayout(host,"sources");
}
function rankPanel(label,entries,lang,onPick,limit=10){
 const a=el("article",undefined,"panel source-chart");a.append(el("h3",label));addFullscreenButton(a,lang);const scale=Math.max(1,...entries.map(x=>x[1]));
 for(const [name,n] of entries.slice(0,limit)){const row=button("",()=>onPick?.(name));row.className="rank-row";row.disabled=!onPick;const label=el("span",name,"rank-label"),track=el("span",undefined,"rank-track"),bar=el("span",undefined,"rank-bar");bar.style.width=n/scale*100+"%";track.append(bar);row.append(label,track,el("strong",format(n,lang)));row.title=name+" · "+format(n,lang);a.append(row)}
 if(!entries.length)a.append(el("p",text(lang,"Нет записей","No records")));return a
}
function utilityChart(label,entries,lang,onPick,mode){
 const a=el("article",undefined,"panel source-chart");
 a.append(el("h3",label));addFullscreenButton(a,lang);
 if(!entries.length){a.append(el("p",text(lang,"Нет записей","No records")));return a}
 const colors=["#42a6ac","#6489cf","#dfb16c","#a687d2","#68b986","#c97791","#91a5bb","#be8c60"];
 if(mode==="donut"){
  const total=entries.reduce((n,e)=>n+e[1],0),chart=el("div",undefined,"utility-donut"),legend=el("div",undefined,"utility-legend");
  let offset=0;const stops=[];
  entries.forEach(([name,n],i)=>{const c=colors[i%colors.length],end=offset+n/total*100;stops.push(c+" "+offset+"% "+end+"%");offset=end;const b=button("",()=>onPick(name)),sw=el("span",undefined,"utility-swatch");sw.style.backgroundColor=c;b.append(sw,el("span",name),el("strong",format(n,lang)));b.title=name+" · "+format(n,lang);legend.append(b)});
  chart.style.background="conic-gradient("+stops.join(",")+")";chart.setAttribute("role","img");chart.setAttribute("aria-label",label+" · "+format(total,lang));chart.append(el("strong",format(total,lang)));const layout=el("div",undefined,"utility-donut-layout");layout.append(chart,legend);a.append(layout);
 }else{
  const peak=Math.max(1,...entries.map(e=>e[1])),bars=el("div",undefined,"utility-columns");
  entries.forEach(([name,n],i)=>{const b=button("",()=>onPick(name));b.title=name+" · "+format(n,lang);const column=el("span",undefined,"utility-column-track"),fill=el("span");fill.style.height=n/peak*100+"%";fill.style.backgroundColor=colors[i%colors.length];column.append(fill);b.append(el("strong",format(n,lang)),column,el("span",name));bars.append(b)});a.append(bars);
 }return a
}
export function renderUtilities(host,source,report,f,lang,mode="report"){
 const L=(ru,en)=>text(lang,ru,en);host.replaceChildren();
 const controls=el("div",undefined,"source-toolbar"),dims=[["location","Локация","Location"],["project","Проект","Project"],["utility","Утилита","Utility"],["product","Программа","Software"],["user","Пользователь","User"],["hour","Час UTC","Hour UTC"]];
 const base=selectSourceRows(source,report,"utilities",f);
 for(const [key,ru,en] of dims){const lab=el("label",L(ru,en)),select=el("select"),all=el("option",L("Все","All"));all.value="";select.append(all);
  const values=[...new Set(base.map(r=>key==="hour"?r.time.slice(11,13):r[key]))].sort();if(utilityFilters[key]&&!values.includes(utilityFilters[key]))delete utilityFilters[key];
  for(const x of values){const o=el("option",x);o.value=x;select.append(o)}select.value=utilityFilters[key]??"";select.onchange=()=>{utilityFilters[key]=select.value;renderUtilities(host,source,report,f,lang,mode)};lab.append(select);controls.append(lab)
 }
 controls.append(button(L("Сброс фильтров утилит","Reset utility filters"),()=>{utilityFilters={};renderUtilities(host,source,report,f,lang,mode)}));host.append(controls);
 const rows=selectSourceRows(source,report,"utilities",f,utilityFilters),s=utilitySummary(rows);
 host.append(el("p",L("Отдельный журнал запусков утилит. Не выводится из опроса процессов и не доказывает время работы. Данные синтетические; источник не подключён.","Independent utility launch log. Not inferred from process polling and not evidence of duration. Synthetic data; source not connected."),"report-note"));
 const kpis=el("div",undefined,"report-kpis");kpis.dataset.utilityWidget="kpis";for(const [label,value] of [[L("Запусков","Launches"),s.total],[L("Утилит","Utilities"),s.unique],[L("Пользователей","Users"),s.users],[L("Компьютеров","Computers"),s.devices]]){const a=el("article",undefined,"panel report-kpi");a.append(el("span",label),el("strong",format(value,lang)));kpis.append(a)}if(mode!=="raw")host.append(kpis);
 const grid=el("div",undefined,"utility-grid");for(const [key,ru,en] of dims.filter(([k])=>mode==="analytics"||mode==="report"&&k==="utility")){const entries=key==="hour"?[...s.groups.hour].sort((a,b)=>a[0].localeCompare(b[0])):s.groups[key];const pick=k=>{utilityFilters[key]=k;renderUtilities(host,source,report,f,lang,mode)};const chart=["location","product"].includes(key)?utilityChart(L(ru,en),entries,lang,pick,"donut"):["project","hour"].includes(key)?utilityChart(L(ru,en),entries,lang,pick,"column"):rankPanel(L(ru,en),entries,lang,pick,12);chart.dataset.utilityWidget=key;grid.append(chart)}if(mode!=="raw")host.append(grid);
 if(mode==="analytics"){const m=el("article",undefined,"panel source-chart");m.dataset.utilityWidget="heat";const t=el("table",undefined,"report-matrix"),head=el("tr");m.append(el("h3",L("Запуски утилит по часам, шт.","Utility launches by hour, count")));addFullscreenButton(m,lang);head.append(el("th",L("Утилита","Utility")));for(let h=0;h<24;h++)head.append(el("th",String(h).padStart(2,"0")));t.append(head);for(const [name] of s.groups.utility){const tr=el("tr");tr.append(el("th",name));const counts=new Map();for(const r of rows)if(r.utility===name){const h=r.time.slice(11,13);counts.set(h,(counts.get(h)??0)+1)}for(let h=0;h<24;h++){const key=String(h).padStart(2,"0"),v=counts.get(key)??0,td=el("td",v?String(v):"·");td.title=name+" · "+key+":00 · "+(v||L("нет наблюдений","not observed"));if(v)td.style.backgroundColor="#39b7bd"+Math.min(255,50+v*6).toString(16).padStart(2,"0");tr.append(td)}t.append(tr)}const scroll=el("div",undefined,"heat-scroll");scroll.append(t);m.append(scroll);host.append(m);applyUtilityLayout(host,mode);grid.remove();return}
 const section=el("article",undefined,"panel source-panel");section.dataset.utilityWidget="table";section.append(el("h2",L("Все запуски утилит","All utility events")));const table=el("div");section.append(table);host.append(section);renderTable(table,rows,"utilities",lang,mode==="raw"?"utility-raw":"utilities",profile=>exportSourceCsv(source,report,"utilities",f,utilityFilters,profile));applyUtilityLayout(host,mode);grid.remove();
}
export function renderExecutive(host,report,source,f,lang,config=defaultExecutiveConfig()){
 const L=(ru,en)=>text(lang,ru,en),s=executiveSummary(report,source,f);const section=el("section",undefined,"executive"),grid=el("div",undefined,"executive-grid");
 section.append(el("h2",L("Сводка портфеля и использования ПО","Portfolio and software usage summary")),el("p",L("Показатели POLL за выбранный период. Расчётные часы, не лицензии. Минимумы — только наблюдаемые будние дни; категории ПК демонстрационные. «—» означает недостаток сведений.","POLL indicators for the selected period. Estimated hours, not licenses. Minimums use observed weekdays only; computer categories are synthetic. — means insufficient evidence."),"report-note"));
 const reasons={12:L("Нет подтверждённого полного покрытия портфеля","No verified complete portfolio coverage"),13:L("Нет полного календаря, списка пользователей и покрытия","No complete calendar, user roster or coverage"),21:L("Нет полного календаря и покрытия","No complete calendar or coverage")};

 let intervalCache=null;
 function metricIntervals(){if(intervalCache)return intervalCache;
  const intervals=[];let date=new Date(f.from+"T00:00:00Z"),end=new Date(f.to+"T00:00:00Z");
  const span=Math.floor((end-date)/86400000)+1,step=Math.max(1,Math.ceil(span/30));
  for(let i=0;i<span;i+=step){const from=date.toISOString().slice(0,10),last=new Date(Math.min(+end,+date+(step-1)*86400000)),to=last.toISOString().slice(0,10);intervals.push({from,to,summary:executiveSummary(report,source,{...f,from,to})});date.setUTCDate(date.getUTCDate()+step)}
  intervalCache=intervals;return intervalCache;
 }
 function openMetric(k){
  const dialog=el("dialog",undefined,"tool-dialog executive-detail"),heading=el("div",undefined,"dialog-head"),title=el("h2",k.label),close=button(L("Закрыть","Close"),()=>dialog.close());
  heading.append(title,close);dialog.append(heading,el("strong",format(k.value,lang)),el("p",L("Выбранный период: ","Selected period: ")+f.from+" — "+f.to));
  if(!k.group&&reasons[k.index])dialog.append(el("p",reasons[k.index]));
  const points=metricIntervals().map(p=>({from:p.from,to:p.to,value:p.summary[k.group||"cards"][k.index]}));
  dialog.append(el("h3",L("Динамика по интервалам","Trend by interval")),el("p",L("Каждый интервал рассчитан отдельно; значения не суммируются. Неизвестные значения не заменяются нулями.","Each interval is calculated independently; values are not summed. Unknown values are not replaced with zeros."),"report-note"));
  const composite=!k.group&&[0,15,19,23].includes(k.index);
  const labels=composite?(k.index===0?[L("Продукты","Products"),L("Версии","Versions")]:[L("Всего часов","Total hours"),L("Часов на ПК-день","Hours per device-day")]):[k.label];
  const series=labels.map((label,j)=>({label,values:points.map(p=>{if(!composite)return typeof p.value==="number"&&Number.isFinite(p.value)?p.value:null;if(typeof p.value!=="string")return null;const parts=p.value.split(" / ");if(parts.length!==2||!parts[j].trim())return null;const n=Number(parts[j]);return Number.isFinite(n)?n:null})}));
  for(const item of series){const numeric=item.values.filter(v=>v!==null);if(!numeric.length)continue;
   dialog.append(el("h4",item.label));const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 640 220");svg.setAttribute("role","img");svg.setAttribute("aria-label",item.label);svg.style.width="100%";svg.style.maxHeight="240px";
   const add=(tag,attrs)=>{const node=document.createElementNS(ns,tag);for(const [key,v] of Object.entries(attrs))node.setAttribute(key,String(v));svg.append(node);return node};
   const lo=Math.min(0,...numeric),hi=Math.max(lo+1,...numeric);for(let j=0;j<=4;j++){const y=190-j*42;add("line",{x1:58,y1:y,x2:620,y2:y,stroke:"currentColor",opacity:.15});add("text",{x:52,y:y+4,"text-anchor":"end",fill:"currentColor","font-size":11}).textContent=format(lo+(hi-lo)*j/4,lang)}
   let previous=null;item.values.forEach((v,i)=>{if(v===null){previous=null;return}const x=58+i*562/Math.max(1,points.length-1),y=190-(v-lo)*168/(hi-lo);if(previous)add("line",{x1:previous.x,y1:previous.y,x2:x,y2:y,stroke:"currentColor","stroke-width":2});const dot=add("circle",{cx:x,cy:y,r:3,fill:"currentColor"}),tip=document.createElementNS(ns,"title");tip.textContent=points[i].from+": "+format(v,lang);dot.append(tip);previous={x,y}});
   if(points.length){add("text",{x:58,y:212,fill:"currentColor","font-size":11}).textContent=points[0].from;add("text",{x:620,y:212,"text-anchor":"end",fill:"currentColor","font-size":11}).textContent=points.at(-1).to}dialog.append(svg);
  }
  if(!series.some(item=>item.values.some(v=>v!==null)))dialog.append(el("p",L("Числовой ряд отсутствует; значения приведены в таблице.","No numeric series; see the table.")));
  const table=el("table"),head=el("thead"),hr=el("tr");for(const label of [L("Начало","From"),L("Конец","To"),L("Значение","Value")])hr.append(el("th",label));head.append(hr);table.append(head);const body=el("tbody");for(const p of points){const row=el("tr");for(const v of [p.from,p.to,format(p.value,lang)])row.append(el("td",v));body.append(row)}table.append(body);const wrap=el("div",undefined,"table-wrap");wrap.append(table);dialog.append(wrap);dialog.addEventListener("close",()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 }
 grid.style.setProperty("--kpi-columns",String(validateExecutiveConfig(config).columns));
 function bindMetric(a,k){a.tabIndex=0;a.setAttribute("role","button");a.onclick=()=>openMetric(k);a.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openMetric(k)}}}
 for(const k of executivePresentation(config,s.cards,lang)){const a=el("article",undefined,"panel executive-card"),value=el("strong",format(k.value,lang));a.dataset.kpi=String(k.index+1);a.title=k.label;bindMetric(a,k);value.style.fontSize=k.fontSize+"px";if(k.color)a.style.borderTopColor=k.color;a.append(el("span",k.title),value);if(k.title!==k.label)a.append(el("small",k.label));if(reasons[k.index])a.append(el("small",reasons[k.index]));grid.append(a)}section.append(grid);
 const statSection=el("section",undefined,"executive-statistics");statSection.append(el("h3",L("Средние значения и статистическое распределение","Averages and statistical distribution")),el("p",L("Выберите показатель и способ обработки экстремальных значений. Выборки строятся по известным положительным POLL-наблюдениям и расчётным сеансам выбранного периода.","Choose a metric and outlier treatment. Samples use known positive POLL observations and estimated sessions in the selected period."),"report-note"));
 const samples=[["softwarePerComputer",L("Различных программ на один компьютер за период","Distinct software per computer over period"),L("Одна запись на компьютер","One value per computer")],["softwarePerUser",L("Различных программ на одного пользователя за период","Distinct software per user over period"),L("Одна запись на пользователя","One value per user")],["simultaneousSoftwarePerUser",L("Одновременно работающих программ у пользователя","Concurrent software per user"),L("Пользователь × пятиминутный интервал","User × five-minute interval")],["simultaneousSoftwarePerComputer",L("Одновременно работающих программ на компьютере","Concurrent software per computer"),L("Компьютер × пятиминутный интервал","Computer × five-minute interval")],["dailyPeakComputersPerSoftware",L("Пиковое число компьютеров на одну программу в день","Daily peak computers per software"),L("Программа × день","Software × day")],["peakDurationMinutes",L("Продолжительность непрерывного пикового периода ПО, мин","Continuous software peak duration, min"),L("Программа × день; длина самой продолжительной непрерывной серии пиковых пятиминуток","Software × day; longest consecutive run of peak five-minute slots")],["sessionMinutes",L("Продолжительность расчётного сеанса, мин","Estimated session duration, min"),L("Расчётный сеанс","Estimated session")],["dailyActiveComputers",L("Активных компьютеров в день","Active computers per day"),L("Одна запись на день","One value per day")]];
 const metric=el("select"),method=el("select"),methods=[["raw",L("Все значения","All values")],["iqr",L("Исключить выбросы по IQR (1,5 × IQR)","Exclude IQR outliers (1.5 × IQR)")],["trim",L("Исключить ниже P05 и выше P95","Exclude below P05 and above P95")],["winsor",L("Винзоризация: ограничить P05–P95","Winsorize: clamp to P05–P95")]];
 for(const [id,label] of samples){const o=el("option",label);o.value=id;metric.append(o)}for(const [id,label] of methods){const o=el("option",label);o.value=id;method.append(o)}
 const controls=el("div",undefined,"executive-stat-controls");for(const [label,select] of [[L("Показатель","Metric"),metric],[L("Обработка выбросов","Outlier treatment"),method]]){const l=el("label",label);l.append(select);controls.append(l)}statSection.append(controls);const result=el("div",undefined,"executive-stat-result");statSection.append(result);
 function quantile(sorted,q){if(!sorted.length)return null;const pos=(sorted.length-1)*q,lo=Math.floor(pos),hi=Math.ceil(pos);return sorted[lo]+(sorted[hi]-sorted[lo])*(pos-lo)}
 function describe(values,mode){const raw=values.filter(Number.isFinite).slice().sort((a,b)=>a-b),n=raw.length;if(!n)return {raw:0,used:0,excluded:0,mean:null,median:null,min:null,max:null,std:null,p25:null,p75:null,p90:null,p95:null,iqr:null};const p05=quantile(raw,.05),p25=quantile(raw,.25),p75=quantile(raw,.75),p95=quantile(raw,.95),iqr=p75-p25;let used=raw.slice(),excluded=0;if(mode==="iqr"){const lo=p25-1.5*iqr,hi=p75+1.5*iqr;used=raw.filter(x=>x>=lo&&x<=hi);excluded=n-used.length}else if(mode==="trim"){used=raw.filter(x=>x>=p05&&x<=p95);excluded=n-used.length}else if(mode==="winsor")used=raw.map(x=>Math.max(p05,Math.min(p95,x)));const mean=used.length?used.reduce((a,b)=>a+b,0)/used.length:null,median=quantile(used,.5),variance=used.length>1?used.reduce((a,b)=>a+(b-mean)**2,0)/(used.length-1):null;return {raw:n,used:used.length,excluded,mean,median,min:used.length?used[0]:null,max:used.length?used.at(-1):null,std:variance===null?null:Math.sqrt(variance),p25:quantile(used,.25),p75:quantile(used,.75),p90:quantile(used,.9),p95:quantile(used,.95),iqr:used.length?quantile(used,.75)-quantile(used,.25):null}}
 function drawStats(){const values=s.stats?.[metric.value]??[],x=describe(values,method.value);result.replaceChildren(el("p",samples.find(v=>v[0]===metric.value)?.[2]??""));const grid=el("div",undefined,"executive-stat-grid");const rows=[[L("Исходная выборка, n","Original sample, n"),x.raw],[L("После обработки, n","After treatment, n"),x.used],[L("Исключено выбросов","Outliers excluded"),method.value==="winsor"?0:x.excluded],[L("Среднее арифметическое","Arithmetic mean"),x.mean],[L("Медиана (P50)","Median (P50)"),x.median],[L("Минимум","Minimum"),x.min],[L("Максимум","Maximum"),x.max],[L("Стандартное отклонение","Standard deviation"),x.std],[L("P25 / Q1","P25 / Q1"),x.p25],[L("P75 / Q3","P75 / Q3"),x.p75],[L("P90","P90"),x.p90],[L("P95","P95"),x.p95],[L("Межквартильный размах (IQR)","Interquartile range (IQR)"),x.iqr]];for(const [label,value] of rows){const card=el("article",undefined,"panel executive-stat-card");card.append(el("span",label),el("strong",format(value,lang)));grid.append(card)}result.append(grid);const notes={raw:L("Экстремальные значения сохранены; среднее чувствительно к ним.","Extreme values retained; mean is sensitive to them."),iqr:L("Исключены значения ниже Q1 − 1,5×IQR и выше Q3 + 1,5×IQR. Исходные данные не удаляются.","Values outside Q1 − 1.5×IQR and Q3 + 1.5×IQR are excluded. Source data is not deleted."),trim:L("Исключены нижние 5% и верхние 5% выборки по эмпирическим перцентилям.","Lowest and highest 5% are excluded using empirical percentiles."),winsor:L("Значения ниже P05 и выше P95 ограничены соответствующими границами; размер выборки не меняется.","Values below P05 and above P95 are clamped to those bounds; sample size is unchanged.")};result.append(el("p",notes[method.value],"report-note"))}
 metric.onchange=drawStats;method.onchange=drawStats;drawStats();section.append(statSection);
 if(s.provisional)section.append(el("p",L("Есть предварительные наблюдения текущего дня.","Contains provisional observations from the current day."),"report-note"));host.prepend(section);
}

/* analytics-statistics-ui: revision 2026-12-27 */
