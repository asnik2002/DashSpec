import {dimensionValues} from "./dimension-filters.mjs";
import {forecastTsv,downloadForecastXlsx} from "./forecast-export.mjs";
import {licenseForecast} from "./license-forecast.mjs";
import {createSourceCatalog} from "./source-data.mjs";
import {paintHeatCell,heatPaletteControl,heatLegend} from "./heat-palette.mjs";
import {updateTableColumn,moveTableColumn,tableColumnValue,tableColumnHighlight} from "./report-columns.mjs";
import {boundedFrequency,virtualReportWindow} from "./report-window.mjs";
import {kpiIds,kpiCaptions,zoomIds,validateReportElements,reorderReportElement,reportKpiPresentation} from "./report-elements.mjs";
import {renderPollGantt} from "./poll-gantt-ui.mjs";
import {addFullscreenButton,chartFullscreenActive} from "./chart-fullscreen.mjs";
import {executiveIds,executiveLabels,moveExecutiveCard,defaultExecutiveConfig,validateExecutiveConfig} from "./executive-settings.mjs";
import {ctrlDropTarget,installTableFilters,installButtonTips,tableRecordMatches,hasTableRecordFilter,resetTableColumnFilterScope} from "./ui-controls.mjs";
// Render reports with local DOM/Canvas only; no external libraries.
import {buildReport,zoomRange,brushedRange,reportTrendSeries,reportMeasure,describeReportSamples,reportPresentation,heatMeasure,periodConcurrentPeak,dailyConcurrentPresence,concurrentUsersByDay,concurrentUserDayPoints,concurrentComputersByDay,concurrentComputerDayPoints} from "./report-model.mjs";
import {defaultReportPage,validateReportPage,moveReportWidget,dropReportWidget,reportTypes,trendMetrics,resizeReportWidget,moveVisibleReportWidget,toggleReportWidgetWidth,reportGridPositions,setReportPosition} from "./report-settings.mjs";
const dict={
ru:{provisionalCount:"Предварительные наблюдения",observations:"Наблюдения",known:"Известные",products:"Программы",users:"Пользователи",computers:"Компьютеры",mean:"Среднее известных",peak:"Пик наблюдения",trend:"Динамика среднего",ranking:"Рейтинг по среднему",heat:"Тепловая карта активности",quality:"Полнота данных",distribution:"Распределение значений",sourceQuality:"Состояние источников — раздельно",gantt:"Gantt · расчётные сеансы",channel:"Канал",unit:"Единица",table:"Детализация по группам",group:"Группа",count:"Наблюдения",missing:"Нет данных",prelim:"Известные, предварительные",closed:"Известные, закрытые",unknown:"Неизвестные",zoom:"Ctrl + колесо — масштаб; протяните мышью — выделить период",reset:"Сброс масштаба",in:"Приблизить",out:"Отдалить",sample:"Для этого демонстрационного канала — одна запись за пятиминутный интервал в день; это не продолжительность работы и не ёмкость лицензий.",top:"Первые 12 групп по среднему",value:"Значение",date:"Дата UTC",empty:"Нет наблюдений",click:"Нажмите на группу или ячейку для фильтрации"},
en:{provisionalCount:"Provisional observations",observations:"Observations",known:"Known",products:"Software",users:"Users",computers:"Computers",mean:"Mean of known",peak:"Peak observation",trend:"Mean trend",ranking:"Ranking by mean",heat:"Activity heatmap",quality:"Data completeness",distribution:"Value distribution",sourceQuality:"Source status — separately",gantt:"Gantt · estimated sessions",channel:"Channel",unit:"Unit",table:"Grouped details",group:"Group",count:"Observations",missing:"No data",prelim:"Known, provisional",closed:"Known, closed",unknown:"Unknown",zoom:"Ctrl + wheel to zoom; drag to select a period",reset:"Reset zoom",in:"Zoom in",out:"Zoom out",sample:"For this fixture channel: one observation per day over a five-minute interval; not duration or license capacity.",top:"Top 12 groups by mean",value:"Value",date:"UTC date",empty:"No observations",click:"Click a group or cell to filter"}
};

const linkedReportRoots=new WeakSet();
function installLinkedReportSelection(root){if(!root||linkedReportRoots.has(root))return;linkedReportRoots.add(root);root.addEventListener("click",event=>{const row=event.target?.closest?.("tr");if(!row||!row.closest(".report-matrix,.concurrent-user-list,.table-wrap"))return;if(!row.querySelector("button,a,[role=button]"))return;const table=row.closest("table");if(!table)return;for(const old of table.querySelectorAll("tr.linked-selection-active")){old.classList.remove("linked-selection-active");old.setAttribute("aria-selected","false")}row.classList.add("linked-selection-active");row.setAttribute("aria-selected","true")},true)}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const fmt=n=>n===null||n===undefined?"—":Number(n.toFixed(2)).toLocaleString();
let key="",range=null;
const openSettings=new Set(),layoutEditing=new Set();
export function resetReportZoom(){key="";range=null}
export function reportConfigPanel(view,lang,pageConfig,onConfig,session=null,expanded=false,onlyWidget=null){
  const config=validateReportPage(pageConfig,view);
  const words=lang==="en"?{layout:"Report layout and widgets",show:"Show",wide:"Full width",type:"Type",color:"Color",font:"Font, px",height:"Height, px",x:"X caption",y:"Y caption",note:"Comment",up:"Move up",down:"Move down",reset:"Reset page layout",line:"Line","multi-line":"Multi-series lines",area:"Area",column:"Columns",bar:"Bars",dot:"Dots",donut:"Donut",pie:"Pie",heatmap:"Heatmap",table:"Table"}:{layout:"Настройки отчёта и виджетов",show:"Показывать",wide:"На всю ширину",type:"Вид",color:"Цвет",font:"Шрифт, px",height:"Высота, px",x:"Подпись X",y:"Подпись Y",note:"Комментарий",up:"Выше",down:"Ниже",reset:"Сброс настроек страницы",line:"Линия","multi-line":"Несколько рядов",area:"Область",column:"Столбцы",bar:"Полосы",dot:"Точки",donut:"Кольцо",pie:"Круг",heatmap:"Тепловая карта",table:"Таблица"};
  const labels=id=>words[id]??id;
  const en=lang==="en",measureLabels=en?{"mean":"Primary measure (POLL: estimated hours)","known-share":"Known / received, %","positive-share":"Positive / known, %"}:{"mean":"Основной показатель (POLL: расчётные часы)","known-share":"Известные / полученные, %","positive-share":"Положительные / известные, %"};
  const t=k=>dict[lang]?.[k]??dict.ru[k]??k;
    const details=el("details",undefined,"report-config");details.open=expanded||openSettings.has(view);
    details.addEventListener("toggle",()=>{if(details.open)openSettings.add(view);else openSettings.delete(view)});
    details.append(el("summary",labels("layout")));
    if(session&&!onlyWidget){
      const en=lang==="en",bar=el("div",undefined,"report-toolbar");
      const status=el("strong",(session.draft?(en?"Preview — not saved":"Предпросмотр — не сохранён"):(en?"Published":"Опубликовано"))+" · v"+session.version);
      status.setAttribute("role","status");bar.append(status);
      const button=(name,fn,disabled=false)=>{const b=el("button",name);b.disabled=disabled;b.onclick=()=>{openSettings.add(view);fn()};bar.append(b)};
      if(typeof session.undo==="function"&&typeof session.redo==="function"){
        button((en?"Undo":"Отменить действие")+" ("+(session.undoDepth??0)+")",session.undo,!session.canUndo);
        button((en?"Redo":"Повторить действие")+" ("+(session.redoDepth??0)+")",session.redo,!session.canRedo);
      }
      button(en?"Publish changes":"Опубликовать изменения",session.publish,!session.draft);
      button(en?"Discard draft":"Отменить черновик",session.discard,!session.draft);
      const l=el("label",en?"Revision":"Версия"),select=el("select");
      for(const v of session.versions){const o=el("option","v"+v);o.value=String(v);select.append(o)}
      select.value=String(session.version);l.append(select);bar.append(l);
      button(en?"Preview revision":"Предпросмотр версии",()=>session.restore(Number(select.value)));
      button(en?"Export profile":"Экспорт профиля",session.export,session.draft);
      const file=el("input");file.type="file";file.accept=".json,application/json";file.hidden=true;
      file.onchange=()=>{const f=file.files?.[0];file.value="";if(f)session.import(f)};
      button(en?"Import profile":"Импорт профиля",()=>file.click());bar.append(file);details.append(bar);
      if(session.templates){
        const form=el("div",undefined,"report-toolbar"),name=el("input"),choose=el("select"),msg=el("span");name.maxLength=64;name.placeholder=en?"New template name":"Имя нового шаблона";name.setAttribute("aria-label",name.placeholder);choose.setAttribute("aria-label",en?"Saved templates":"Сохранённые шаблоны");msg.setAttribute("role","status");form.append(name,choose);
        const refresh=()=>{choose.replaceChildren();for(const title of session.templates()){const o=el("option",title);o.value=title;choose.append(o)}};try{refresh()}catch(e){msg.textContent=e.message}
        const action=(title,fn)=>{const b=el("button",title);b.onclick=()=>{try{fn();refresh()}catch(e){msg.textContent=e.message}};form.append(b)};
        action(en?"Save named template":"Сохранить шаблон",()=>{session.saveTemplate(name.value.trim());name.value="";msg.textContent=en?"Saved locally":"Сохранён локально"});
        action(en?"Preview template":"Предпросмотр шаблона",()=>session.loadTemplate(choose.value));
        action(en?"Remove selected template":"Удалить выбранный шаблон",()=>{if(choose.value&&window.confirm(en?"Remove selected local template?":"Удалить выбранный локальный шаблон?"))session.removeTemplate(choose.value)});
        details.append(el("h3",en?"Dashboard templates (local)":"Шаблоны дашбордов (локальные)"),form,msg);
      }
    }

    const update=next=>{openSettings.add(view);onConfig(next)};
    const reset=el("button",labels("reset"));reset.onclick=()=>update(defaultReportPage(view));details.append(reset);
    const cards=el("div",undefined,"report-config-grid");let dragged=null;
    for(const id of config.order){
      if(onlyWidget&&id!==onlyWidget)continue;
      const w=config.widgets[id],card=el("fieldset",undefined,"report-config-card");const legend=el("legend",id==="userPeak"?(view==="computers"?(en?"Heatmap · Peak concurrent computers":"Тепловая карта · Максимум одновременно работающих компьютеров по дням"):(en?"Heatmap · Peak concurrent users":"Тепловая карта · Максимум одновременно работающих пользователей по дням")):t(id)),handle=el("span","↕","report-drag-handle");
      handle.draggable=true;handle.title=lang==="ru"?"Перетащите для изменения порядка":"Drag to reorder";
      handle.addEventListener("dragstart",e=>{dragged=id;e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move"});
      handle.addEventListener("dragend",()=>{dragged=null});
      card.addEventListener("dragover",e=>{if(dragged)e.preventDefault()});
      card.addEventListener("drop",e=>{if(!dragged)return;e.preventDefault();const from=dragged;dragged=null;update(dropReportWidget(config,view,from,id))});
      legend.append(handle);card.append(legend);
      const patch=(k,v)=>{const next=validateReportPage(config,view);next.widgets[id][k]=v;update(next)};
      const input=(key,caption,type,min,max,step)=>{
        const l=el("label",labels(caption)),i=el("input");i.type=type;
        if(type==="checkbox")i.checked=w[key];else i.value=w[key];
        if(min!==undefined){i.min=min;i.max=max;i.step=step}
        if(type==="text")i.maxLength=key==="annotation"?240:80;
        i.disabled=key==="visible"&&["trend","quality","sourceQuality"].includes(id);
        i.onchange=()=>patch(key,type==="checkbox"?i.checked:type==="number"?Number(i.value):i.value);l.append(i);card.append(l)
      };
      input("visible","show","checkbox");input("wide","wide","checkbox");
      const pos=reportGridPositions(config,view)[id];if(pos){const l=el("label",en?"Position":"Позиция"),i=el("input");i.type="number";i.min=1;i.max=Object.keys(reportGridPositions(config,view)).length;i.value=pos.position;i.onchange=()=>{try{update(setReportPosition(config,view,id,Number(i.value)))}catch(e){i.value=pos.position}};l.append(i);card.append(l,el("small",(en?"Row / column / span: ":"Строка / столбец / ширина: ")+pos.row+" / "+pos.column+" / "+pos.span))}
      if(["trend","ranking","heat","quality","distribution","gantt","userPeak"].includes(id))input("showValues",en?"Show values":"Показывать значения","checkbox");
      if(["trend","distribution","gantt"].includes(id)){input("showAxes",en?"Show axes":"Отображать оси","checkbox");input("showGrid",en?"Show grid":"Сетка","checkbox")}
      if(["trend","quality","gantt","heat","userPeak"].includes(id))input("showLegend",en?"Show legend":"Показывать легенду","checkbox");
      if(id==="heat"){const l=el("label",en?"Heat measure":"Показатель тепловой карты"),select=el("select");for(const [v,name] of [...(view==="programs"?[["concurrent",en?"Peak simultaneous observed presences":"Пик одновременного присутствия ПО"]]:[]),["sessions",en?"Estimated session starts":"Начала расчётных сеансов"],["hours",en?"Estimated hours":"Расчётные часы"],["positive",en?"Positive observations":"Положительные наблюдения"]]){const o=el("option",name);o.value=v;select.append(o)}select.value=w.metric;select.onchange=()=>patch("metric",select.value);l.append(select);card.append(l)}
      if(reportTypes[id].length>1){const l=el("label",labels("type")),select=el("select");for(const type of reportTypes[id]){const o=el("option",labels(type));o.value=type;select.append(o)}select.value=w.type;select.onchange=()=>patch("type",select.value);l.append(select);card.append(l)}
      if(["heat","userPeak"].includes(id)){card.append(heatPaletteControl(lang,w.color,v=>patch("color",v)));input("color",en?"Custom colour":"Свой цвет","color");const l=el("label",en?"Cell text colour":"Цвет цифр в ячейках"),sel=el("select");for(const [v,n] of [["auto",en?"Automatic contrast":"Автоматический контраст"],["#000000",en?"Black":"Чёрный"],["#ffffff",en?"White":"Белый"],["custom",en?"Custom":"Свой цвет"]]){const o=el("option",n);o.value=v;sel.append(o)}sel.value=["auto","#000000","#ffffff"].includes(w.textColor)?w.textColor:"custom";sel.onchange=()=>patch("textColor",sel.value==="custom"?"#203040":sel.value);l.append(sel);card.append(l);if(sel.value==="custom")input("textColor",en?"Custom text colour":"Свой цвет цифр","color")}else if(["trend","ranking","distribution","gantt"].includes(id))input("color","color","color");
      input("fontSize","font","number",10,24,1);if(id==="heat"){const l=el("label",en?"Height mode":"Способ задания высоты"),sel=el("select");for(const [v,n] of [["pixels",en?"Pixels":"Пиксели"],["rows",en?"Number of rows":"Количество строчек"]]){const o=el("option",n);o.value=v;sel.append(o)}sel.value=w.heightMode;sel.onchange=()=>patch("heightMode",sel.value);l.append(sel);card.append(l);if(w.heightMode==="rows")input("visibleRows",en?"Visible rows":"Количество строчек","number",1,200,1);else input("height","height","number",160,720,20)}else input("height","height","number",160,720,20);
      for(const [key,caption,options] of (id==="gantt"?[["pageSize",en?"Lanes per page":"Дорожек на странице",[10,25,50,100]]]:id==="table"?[["pageSize",en?"Groups per page":"Групп на странице",[25,50,100,200]],["sessionPageSize",en?"Sessions per page":"Сеансов на странице",[25,50,100,200]]]:[])){
        const l=el("label",caption),sel=el("select");for(const n of options){const o=el("option",String(n));o.value=String(n);sel.append(o)}sel.value=String(w[key]);sel.onchange=()=>patch(key,Number(sel.value));l.append(sel);card.append(l)
      }
      if(id==="trend"){const l=el("label",en?"Measure":"Показатель"),select=el("select",undefined,"report-measure");for(const metric of trendMetrics){const o=el("option",measureLabels[metric]);o.value=metric;select.append(o)}select.value=w.metric;select.onchange=()=>patch("metric",select.value);l.append(select);card.append(l)}
      if(["trend","distribution"].includes(id)){input("xLabel","x","text");input("yLabel","y","text")}
      input("annotation","note","text");
      const actions=el("div",undefined,"report-toolbar");for(const [offset,caption] of [[-1,"up"],[1,"down"]]){const b=el("button",labels(caption));b.disabled=config.order.indexOf(id)+offset<0||config.order.indexOf(id)+offset>=config.order.length;b.onclick=()=>update(moveReportWidget(config,view,id,offset));actions.append(b)}
      card.append(actions);cards.append(card);
    }
    details.append(cards);
    if(onlyWidget){reset.hidden=true;return details}
    const elements=el("details",undefined,"report-elements-config");elements.open=false;elements.append(el("summary",en?"Individual KPI and zoom controls":"Отдельные KPI и кнопки масштаба"));
    const ep=config.elements,changeElements=next=>update({...config,elements:validateReportElements(next)});
    const cols=el("label",en?"KPI columns":"Столбцов KPI"),sel=el("select");for(const n of [2,3,4,5,6,7]){const o=el("option",String(n));o.value=String(n);sel.append(o)}sel.value=String(ep.columns);sel.onchange=()=>changeElements({...ep,columns:Number(sel.value)});cols.append(sel);elements.append(cols);
    const elementGrid=el("div",undefined,"report-config-grid");
    const orderTools=(card,kind,id,order)=>{const b=el("div",undefined,"report-toolbar");for(const [step,title] of [[-1,en?"Up":"Выше"],[1,en?"Down":"Ниже"]]){const target=order[order.indexOf(id)+step],btn=el("button",title);btn.disabled=!target;btn.onclick=()=>changeElements(reorderReportElement(ep,kind,id,target));b.append(btn)}card.append(b)};
    for(const id of ep.kpiOrder){
      const w=ep.kpis[id],card=el("fieldset",undefined,"report-element-card report-config-grid"),legend=el("legend",kpiCaptions[id][en?1:0]);card.append(legend);
      for(const [k,caption,type] of [["visible",en?"Show":"Показать","checkbox"],["titleRu","RU","text"],["titleEn","EN","text"],["color",en?"Color":"Цвет","color"],["fontSize",en?"Font px":"Шрифт, px","number"],["span",en?"Grid columns":"Колонок сетки","number"],["minHeight",en?"Minimum height (0 = auto)":"Мин. высота (0 = авто)","number"],["labelSize",en?"Label font px":"Шрифт подписи, px","number"]]){
        const l=el("label",caption),i=el("input");i.type=type;if(type==="checkbox"){i.checked=w[k];i.disabled=["received","provisional"].includes(id)}else i.value=w[k]??(k==="minHeight"?0:k==="labelSize"?14:1);if(type==="number"){i.min=k==="span"?1:k==="minHeight"?0:k==="labelSize"?10:14;i.max=k==="span"?7:k==="minHeight"?320:k==="labelSize"?24:36;i.step=1}if(type==="text")i.maxLength=80;
        i.onchange=()=>{i.setCustomValidity?.("");const next=structuredClone(ep);next.kpis[id][k]=type==="checkbox"?i.checked:type==="number"?Number(i.value):i.value;try{changeElements(next)}catch(e){i.setCustomValidity?.(e.message);i.reportValidity?.()}};l.append(i);card.append(l)
      }orderTools(card,"kpi",id,ep.kpiOrder);elementGrid.append(card)
    }
    for(const id of ep.zoomOrder){const card=el("fieldset",undefined,"report-element-card"),l=el("label",t(id)),i=el("input");i.type="checkbox";i.checked=ep.zoom[id].visible;i.disabled=id==="reset";i.onchange=()=>{const next=structuredClone(ep);next.zoom[id].visible=i.checked;changeElements(next)};l.append(i);card.append(l);
      for(const [key,label,type] of [["titleRu","RU","text"],["titleEn","EN","text"],["fontSize",en?"Font px":"Шрифт, px","number"],["color",en?"Color (#RRGGBB or empty)":"Цвет (#RRGGBB или пусто)","text"],["minWidth",en?"Min width px":"Мин. ширина, px","number"]]){
        const field=el("label",label),input=el("input");input.type=type;input.value=ep.zoom[id][key]??(key==="fontSize"?14:key==="minWidth"?0:"");if(type==="number"){input.min=key==="minWidth"?0:10;input.max=key==="minWidth"?320:24;input.step=1}else input.maxLength=key==="color"?7:80;
        input.onchange=()=>{input.setCustomValidity?.("");const next=structuredClone(ep);next.zoom[id][key]=type==="number"?Number(input.value):input.value;try{changeElements(next)}catch(e){input.setCustomValidity?.(e.message);input.reportValidity?.()}};field.append(input);card.append(field);
      }orderTools(card,"zoom",id,ep.zoomOrder);elementGrid.append(card)}
    elements.append(elementGrid);details.append(elements);
    // Column profiles share the existing report draft/history rather than a second storage path.
    const tableDetails=el("details",undefined,"report-elements-config");tableDetails.append(el("summary",en?"Table columns: order, width, pinning, formats":"Колонки таблиц: порядок, ширина, закрепление, формат"));
    for(const kind of ["groups","sessions"]){
      const columns=config.tables[kind],block=el("fieldset",undefined,"report-config-card");
      block.append(el("legend",kind==="groups"?(en?"Group table":"Таблица групп"):(en?"Session table":"Таблица сеансов")));
      const patch=(next)=>{resetTableColumnFilterScope(view,kind);update({...config,tables:{...config.tables,[kind]:next}})};
      for(const id of columns.order){
        const item=columns.items[id],line=el("div",undefined,"report-toolbar");line.append(el("strong",id));
        const checkbox=el("input");checkbox.type="checkbox";checkbox.checked=item.visible;checkbox.disabled=id===(kind==="groups"?"group":"product");
        checkbox.setAttribute("aria-label",(en?"Show ":"Показать ")+id);checkbox.onchange=()=>patch(updateTableColumn(columns,kind,id,{visible:checkbox.checked}));line.append(checkbox);
        const width=el("input");width.type="number";width.min=64;width.max=600;width.step=4;width.value=String(item.width);width.setAttribute("aria-label",(en?"Width ":"Ширина ")+id);
        width.onchange=()=>{try{patch(updateTableColumn(columns,kind,id,{width:Number(width.value)}))}catch(e){width.setCustomValidity(e.message);width.reportValidity()}};line.append(width);
        const pin=el("input");pin.type="checkbox";pin.checked=item.pinned;pin.setAttribute("aria-label",(en?"Pin ":"Закрепить ")+id);pin.onchange=()=>patch(updateTableColumn(columns,kind,id,{pinned:pin.checked}));line.append(pin);
        for(const field of ["format","highlight"]){const select=el("select");select.setAttribute("aria-label",field+" "+id);for(const value of field==="format"?["text","integer","decimal","percent","hours"]:["none","positive","negative","missing"]){const o=el("option",value);o.value=value;select.append(o)}select.value=item[field];select.onchange=()=>patch(updateTableColumn(columns,kind,id,{[field]:select.value}));line.append(select)}
        for(const delta of [-1,1]){const b=el("button",delta<0?"↑":"↓");b.setAttribute("aria-label",(delta<0?(en?"Move left ":"Левее "):(en?"Move right ":"Правее "))+id);b.disabled=columns.order.indexOf(id)+(delta)<0||columns.order.indexOf(id)+delta>=columns.order.length;b.onclick=()=>patch(moveTableColumn(columns,kind,id,delta));line.append(b)}
        block.append(line);
      }tableDetails.append(block)
    }details.append(tableDetails);
    if(view==="analytics"){
      const box=el("details",undefined,"executive-config");box.open=expanded;box.append(el("summary",en?"Executive KPI settings":"Настройки 24 KPI аналитики"));
      const current=config.executive,change=next=>update({...config,executive:validateExecutiveConfig(next)});
      const cols=el("label",en?"Columns":"Столбцов"),select=el("select");for(const n of [2,3,4,6]){const o=el("option",String(n));o.value=String(n);select.append(o)}select.value=String(current.columns);select.onchange=()=>change({...current,columns:Number(select.value)});cols.append(select);box.append(cols);
      const resetKpi=el("button",en?"Reset KPI layout":"Сбросить настройки KPI");resetKpi.onclick=()=>change(defaultExecutiveConfig());box.append(resetKpi);
      const list=el("div",undefined,"report-config-grid");
      for(const id of current.order){
        const w=current.cards[id],i=executiveIds.indexOf(id),card=el("fieldset",undefined,"report-config-card");card.append(el("legend",executiveLabels[i][en?1:0]));
        const patch=(k,v)=>{const next=structuredClone(current);next.cards[id][k]=v;change(next)};
        for(const [k,title,type] of [["visible",en?"Show":"Показывать","checkbox"],["titleRu","RU","text"],["titleEn","EN","text"],["fontSize",en?"Font px":"Шрифт, px","number"],["color",en?"Accent color (optional #RRGGBB)":"Цвет акцента (необязательно #RRGGBB)","text"]]){
          const l=el("label",title),input=el("input");input.type=type;if(type==="checkbox"){input.checked=w[k];input.disabled=w.visible&&Object.values(current.cards).filter(c=>c.visible).length===1}else input.value=w[k];if(k==="fontSize"){input.min=14;input.max=36;input.step=1}else if(type==="text")input.maxLength=k==="color"?7:100;
          input.onchange=()=>{try{patch(k,type==="checkbox"?input.checked:type==="number"?Number(input.value):input.value);input.setCustomValidity("")}catch(e){input.setCustomValidity(e.message);input.reportValidity()}};l.append(input);card.append(l)
        }
        const actions=el("div",undefined,"report-toolbar");for(const [offset,caption] of [[-1,"up"],[1,"down"]]){const b=el("button",labels(caption));b.disabled=current.order.indexOf(id)+offset<0||current.order.indexOf(id)+offset>=current.order.length;b.onclick=()=>change(moveExecutiveCard(current,id,offset));actions.append(b)}card.append(actions);list.append(card);
      }box.append(list);details.append(box)
    }
    return details;
}
export function renderReport(container,data,filters,view,lang,onFilter,settings,pageConfig=defaultReportPage(view),onConfig=null,session=null,onChartFilter=null,onSummary=null,sourceData=null,onWidgetSettings=null,prepared=null){
 installLinkedReportSelection(container);
  const config=validateReportPage(pageConfig,view);
  const words=lang==="en"?{layout:"Report layout and widgets",show:"Show",wide:"Full width",type:"Type",color:"Color",font:"Font, px",height:"Height, px",x:"X caption",y:"Y caption",note:"Comment",up:"Move up",down:"Move down",reset:"Reset page layout",line:"Line","multi-line":"Multi-series lines",area:"Area",column:"Columns",bar:"Bars",dot:"Dots",donut:"Donut",pie:"Pie",heatmap:"Heatmap",table:"Table"}:{layout:"Настройки отчёта и виджетов",show:"Показывать",wide:"На всю ширину",type:"Вид",color:"Цвет",font:"Шрифт, px",height:"Высота, px",x:"Подпись X",y:"Подпись Y",note:"Комментарий",up:"Выше",down:"Ниже",reset:"Сброс настроек страницы",line:"Линия","multi-line":"Несколько рядов",area:"Область",column:"Столбцы",bar:"Полосы",dot:"Точки",donut:"Кольцо",pie:"Круг",heatmap:"Тепловая карта",table:"Таблица"};
  const labels=id=>words[id]??id;
  const en=lang==="en",measureLabels=en?{"mean":"Primary measure (POLL: estimated hours)","known-share":"Known / received, %","positive-share":"Positive / known, %"}:{"mean":"Основной показатель (POLL: расчётные часы)","known-share":"Известные / полученные, %","positive-share":"Положительные / известные, %"};
  const t=k=>dict[lang]?.[k]??dict.ru[k]??k,base=prepared??buildReport(data,filters,view),k=JSON.stringify(filters);
  if(key!==k||!range){key=k;range=[0,base.days.length-1]}
  const f={...filters,from:base.days[range[0]],to:base.days[range[1]]},m=range[0]===0&&range[1]===base.days.length-1?base:buildReport(data,f,view);
  const hours=m.poll&&config.widgets.trend.metric==="mean",pollMetric=view==="users"?"estimated-user-hours":"estimated-hours",effectiveMetric=hours?pollMetric:config.widgets.trend.metric;
  const measure=point=>reportMeasure(point,effectiveMetric),trendUnit=hours?(en?"h":"ч"):effectiveMetric==="mean"?null:"%";
  const rankValue=g=>m.poll?reportMeasure(g,pollMetric):g.mean;
  const heatValue=g=>heatMeasure(g,m.poll,config.widgets.heat.metric,view==="users");
  const concurrentHeat=m.poll&&view==="programs"&&config.widgets.heat.metric==="concurrent",dailyHeatValue=g=>heatValue(g);
  const heatLabel=concurrentHeat?(en?"Peak simultaneous observed presences":"Пик одновременного присутствия ПО, шт."):m.poll&&config.widgets.heat.metric==="sessions"?(en?"Estimated session starts (count)":"Начала расчётных сеансов, шт."):m.poll&&config.widgets.heat.metric==="hours"?(en?"Estimated hours":"Расчётные часы"):(en?"Positive observations (count)":"Положительные наблюдения, шт.");
  const displayUnit=m.poll?(en?"estimated h":"расч. ч"):m.unit;

  const redraw=next=>{range=next;renderReport(container,data,filters,view,lang,onFilter,settings,config,onConfig,session,onChartFilter,onSummary,sourceData,onWidgetSettings,base)};
  container.replaceChildren();
  if(onSummary)onSummary(container,f,config.executive);
  const kpis=el("div",undefined,"report-kpis");
  const content=reportPresentation(m,lang);
  const kp=reportKpiPresentation(config.elements,content.kpis,m.poll,lang);kpis.style.setProperty?.("--kpi-cols",String(Math.min(config.elements.columns,kp.length)));
  let kpiGesture=null;
  for(const item of kp){
    const a=el("article",undefined,"panel report-kpi");a.setAttribute("data-kpi",item.id);a.style.gridColumn="span "+Math.min(item.span,config.elements.columns,kp.length);const title=el("span",item.title),value=el("strong",fmt(item.value));if(item.minHeight)a.style.minHeight=item.minHeight+"px";title.style.fontSize=item.labelSize+"px";value.style.fontSize=item.fontSize+"px";value.style.color=item.color;a.append(title,value);if(item.title!==item.label)a.append(el("small",item.label,"report-kpi-source"));
    if(onConfig){
      const clear=()=>{kpiGesture=null;a.classList.remove?.("ctrl-dragging")};
      a.addEventListener("pointerdown",e=>{if(!e.ctrlKey||e.button!==0||e.target?.closest?.("button,input,select"))return;kpiGesture={widget:item.id,pointerId:e.pointerId,x:e.clientX,y:e.clientY};a.setPointerCapture(e.pointerId);a.classList.add("ctrl-dragging");e.preventDefault()});
      a.addEventListener("pointerup",e=>{if(kpiGesture?.widget!==item.id)return;const target=document.elementFromPoint?.(e.clientX,e.clientY)?.closest?.("[data-kpi]");const id=target&&kpis.contains?.(target)?ctrlDropTarget(kpiGesture,e,target.getAttribute("data-kpi")):null;clear();if(id)onConfig({...config,elements:reorderReportElement(config.elements,"kpi",item.id,id)})});
      a.addEventListener("pointercancel",clear);a.addEventListener("lostpointercapture",clear);
      if(layoutEditing.has(view)){
        const handle=el("button",en?"Resize KPI":"Размер KPI","report-resize-control");
        handle.type="button";handle.style.touchAction="none";
        handle.setAttribute("aria-label",en?"Resize KPI: arrows change width or height":"Размер KPI: стрелки меняют ширину или высоту");
        let resize=null;
        const apply=(span,height)=>{const next=validateReportElements(config.elements);const k=next.kpis[item.id];k.span=Math.max(1,Math.min(config.elements.columns,kp.length,span));k.minHeight=Math.max(0,Math.min(320,height));if(k.span!==item.span||k.minHeight!==item.minHeight)onConfig({...config,elements:validateReportElements(next)})};
        handle.addEventListener("pointerdown",e=>{if(e.button!==0)return;e.stopPropagation();e.preventDefault();const cols=Math.min(config.elements.columns,kp.length),width=kpis.getBoundingClientRect().width/cols;resize={id:e.pointerId,x:e.clientX,y:e.clientY,width:Math.max(1,width),height:a.getBoundingClientRect().height};handle.setPointerCapture(e.pointerId)});
        handle.addEventListener("pointermove",e=>{if(!resize||resize.id!==e.pointerId)return;const dx=e.clientX-resize.x,dy=e.clientY-resize.y;a.style.gridColumn="span "+Math.max(1,Math.min(config.elements.columns,kp.length,item.span+(Math.abs(dx)<5?0:Math.round(dx/resize.width))));a.style.minHeight=Math.abs(dy)<5?(item.minHeight?item.minHeight+"px":""):Math.max(0,Math.min(320,Math.round(resize.height+dy)))+"px"});
        handle.addEventListener("pointerup",e=>{if(!resize||resize.id!==e.pointerId)return;const g=resize;cancelResize();const dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.abs(dx)<5&&Math.abs(dy)<5)return;apply(item.span+(Math.abs(dx)<5?0:Math.round(dx/g.width)),Math.abs(dy)<5?item.minHeight:Math.round(g.height+dy))});
        const cancelResize=()=>{resize=null;a.style.gridColumn="span "+Math.min(item.span,config.elements.columns,kp.length);a.style.minHeight=item.minHeight?item.minHeight+"px":""};handle.addEventListener("pointercancel",cancelResize);handle.addEventListener("lostpointercapture",cancelResize);
        handle.addEventListener("keydown",e=>{if(e.key==="Escape"&&resize){e.preventDefault();const id=resize.id;cancelResize();if(handle.hasPointerCapture?.(id))handle.releasePointerCapture(id);return}if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();apply(item.span+(e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0),e.key==="ArrowUp"||e.key==="ArrowDown"?Math.round((item.minHeight||a.getBoundingClientRect().height)+(e.key==="ArrowDown"?20:-20)):item.minHeight)});
        a.append(handle);
      }
    }kpis.append(a);
  }
  container.append(kpis,el("p",content.description,"report-purpose"));if(!m.poll)container.append(el("p",t("sample")+" · "+m.unit,"report-note"));
  if(onConfig){
    const bar=el("div",undefined,"report-toolbar"),toggle=el("button",layoutEditing.has(view)?(en?"Finish layout editing":"Завершить настройку расположения"):(en?"Edit layout on dashboard":"Настроить расположение на дашборде"),"report-layout-toggle");
    toggle.setAttribute("aria-pressed",String(layoutEditing.has(view)));
    toggle.onclick=()=>{if(layoutEditing.has(view))layoutEditing.delete(view);else layoutEditing.add(view);redraw(range)};bar.append(toggle,el("small",en?"Hold Ctrl and drag any widget to another grid position.":"Зажмите Ctrl и перетащите виджет на другое место в сетке."));container.append(bar);
  }

  if(session&&session.draft){const banner=el("p",lang==="en"?"Report profile preview — changes are not saved":"Предпросмотр профиля отчётов — изменения не сохранены","report-draft");banner.setAttribute("role","status");container.append(banner);
    const actions=el("div",undefined,"report-toolbar");const save=el("button",en?"Save report draft":"Сохранить черновик отчётов"),discard=el("button",en?"Discard report preview":"Отменить предпросмотр отчётов");
    save.onclick=session.publish;discard.onclick=session.discard;actions.append(save,discard);container.append(actions)}
  if(onConfig&&!onChartFilter)container.append(reportConfigPanel(view,lang,config,onConfig,session));
  const grid=el("div",undefined,"report-grid");container.append(grid);
  const panels=new Map(),resizeControls=new Map();let dashboardDrag=null,ctrlGesture=null,ctrlTarget=null;
  for(const id of config.order){
    const w=config.widgets[id],p=el("article",undefined,"panel report-panel report-"+id+(w.wide?" report-wide":""));
    p.setAttribute("data-widget",id);const pos=reportGridPositions(config,view)[id];if(pos){p.setAttribute("data-grid-row",String(pos.row));p.setAttribute("data-grid-column",String(pos.column));p.setAttribute("data-grid-span",String(pos.span))}
    if(config.widgets[id].visible)grid.append(p);
    panels.set(id,p);
  }
  function renderUserPeak(p){
    const L=(ru,enText)=>en?enText:ru,entries=concurrentUsersByDay(data,f);p.classList.add("concurrent-users");
    const wrap=el("div",undefined,"heat-scroll"),tbl=el("table"),head=el("thead"),hr=el("tr"),tb=el("tbody"),tr=el("tr"),detail=el("div",undefined,"concurrent-users-detail");hr.append(el("th","Max","heat-max-header"),el("th",L("Дата UTC","UTC date")));tr.append(el("td",entries.some(x=>x.peak!==null)?fmt(Math.max(0,...entries.map(x=>x.peak??0))):"—","heat-max-cell"),el("th",L("Пользователи","Users")));
    const userDetail=el("section",undefined,"user-history-detail");
    let selectedUser="";
    function showDay(entry){
      selectHeatDate(wrap,entry.date);detail.replaceChildren();const points=concurrentUserDayPoints(entry),left=el("div"),right=el("div",undefined,"concurrent-user-list"),plot=el("div",undefined,"concurrent-user-plot");
      left.append(el("h3",entry.date),el("p",L("Пик: ","Peak: ")+fmt(entry.peak)+" · "+entry.observed+"/288"),plot);
      function showPoint(point){const info=el("div",undefined,"timeline-user-info");info.append(el("h3",point.time.slice(0,10)!==entry.date?"24:00 UTC":point.time.slice(11,16)+" UTC"),el("span",point.count===null?L("Нет наблюдений","No observations"):L("Пользователей: ","Users: ")+point.count));right.replaceChildren(info);const t=el("table"),h=el("thead"),r=el("tr"),b=el("tbody");const th=el("th",L("Пользователь","User")),copy=el("button","⧉","copy-user-list");copy.title=L("Копировать список пользователей","Copy user list");copy.setAttribute("aria-label",copy.title);copy.onclick=async()=>{try{await navigator.clipboard.writeText(point.users.join("\n"));copy.textContent="✓"}catch{copy.textContent="!";copy.title=L("Копирование недоступно","Clipboard unavailable")}};th.append(copy);r.append(th);h.append(r);for(const user of point.users){const row=el("tr");const td=el("td"),button=el("button",user,"user-history-link");button.setAttribute("aria-pressed",String(user===selectedUser));button.onclick=()=>{showUserHistory(user);for(const b of right.querySelectorAll(".user-history-link"))b.setAttribute("aria-pressed",String(b===button))};td.append(button);row.append(td);b.append(row)}t.append(h,b);right.append(t)}
      renderConcurrentTimeline(left,plot,points,showPoint,en,dayNavigation(entries,entry.date,showDay));detail.append(left,right);
    }
    function showUserHistory(user){
      selectedUser=user;
      userDetail.replaceChildren(el("h3",user+" · "+L("Работа в программах · диаграмма Ганта","Software activity · Gantt chart")));
      const scoped={...f,user,product:"",device:""},period=buildReport(data,scoped,"programs");
      if(!period.usage?.sessions?.length){userDetail.append(el("p",L("Для выбранного пользователя нет расчётных сеансов в выбранном периоде. Отсутствие наблюдений не доказывает простой.","No estimated sessions for this user in the selected period. Missing observations do not prove inactivity.")));return}
      renderPollGantt(userDetail,period.usage.sessions,period.days,lang,patch=>onFilter?.(patch),config.widgets.gantt??{},sourceData?.products??[]);
    }
    const maxPeak=Math.max(0,...entries.map(x=>x.peak??0));
    for(const entry of entries){const th=el("th",entry.date.slice(8,10)+"."+entry.date.slice(5,7));th.dataset.noColumnFilter="true";hr.append(th);const td=el("td"),value=entry.peak,b=el("button",value===null?"·":config.widgets.userPeak.showValues?fmt(value):"","heat-cell");if(entry.date===data.business_day)b.classList.add("heat-preliminary");
      if(value===null){b.classList.add("heat-missing");b.title=entry.date+" · "+L("Нет наблюдений","No observations")}
      else{paintHeatCell(b,value,maxPeak,config.widgets.userPeak.color,config.widgets.userPeak.textColor);b.title=entry.date+" · "+L("Одновременно пользователей: ","Concurrent users: ")+value+" · "+L("Относительно максимума периода","Relative to period maximum")}
      b.setAttribute("aria-label",b.title);b.dataset.heatDate=entry.date;b.setAttribute("aria-pressed","false");b.onclick=()=>showDay(entry);td.append(b);tr.append(td)}head.append(hr);tb.append(tr);tbl.append(head,tb);wrap.append(tbl);if(config.widgets.userPeak.showLegend)p.append(heatLegend(lang,maxPeak,config.widgets.userPeak.color,config.widgets.userPeak.textColor));p.append(wrap,detail,userDetail);if(entries.length)showDay(entries.reduce((best,x)=>x.peak!==null&&(!best||x.peak>=best.peak)?x:best,null)??entries.at(-1));
  }
  function renderComputerPeak(p){
    const L=(ru,eng)=>en?eng:ru,entries=concurrentComputersByDay(data,f);p.classList.add("concurrent-users");
    const wrap=el("div",undefined,"heat-scroll"),table=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody"),row=el("tr"),detail=el("div",undefined,"concurrent-users-detail"),max=Math.max(0,...entries.map(x=>x.peak??0));
    const list=el("section",undefined,"user-history-detail");let selectedDevice="";
    hr.append(el("th","Max","heat-max-header"),el("th",L("Дата UTC","UTC date")));row.append(el("td",entries.some(x=>x.peak!==null)?fmt(max):"—","heat-max-cell"),el("th",L("Компьютеры","Computers")));
    function showDay(entry){
      selectHeatDate(wrap,entry.date);detail.replaceChildren();const left=el("div"),right=el("div",undefined,"concurrent-user-list"),plot=el("div",undefined,"concurrent-user-plot");left.append(el("h3",entry.date),el("p",L("Пик: ","Peak: ")+fmt(entry.peak)+" · "+entry.observed+"/288"),plot);
      function showPoint(point){
        const info=el("div",undefined,"timeline-user-info");info.append(el("h3",point.time.slice(0,10)!==entry.date?"24:00 UTC":point.time.slice(11,16)+" UTC"),el("span",point.count===null?L("Нет наблюдений","No observations"):L("Компьютеров: ","Computers: ")+point.count));right.replaceChildren(info);
        const t=el("table"),h=el("thead"),r=el("tr"),b=el("tbody");r.append(el("th",L("Компьютер","Computer")),el("th",L("ПО, шт.","Software")));h.append(r);
        for(const item of point.devices){const tr=el("tr"),td=el("td"),button=el("button",item.device,"user-history-link");button.setAttribute("aria-pressed",String(item.device===selectedDevice));button.onclick=()=>{
          selectedDevice=item.device;for(const b of right.querySelectorAll(".user-history-link"))b.setAttribute("aria-pressed",String(b===button));
          list.replaceChildren(el("h3",item.device+" · "+L("Работа программ · диаграмма Ганта","Software activity · Gantt chart")));
          const scoped={...f,device:item.device,product:"",user:""},period=buildReport(data,scoped,"computers");
          if(!period.usage?.sessions?.length){list.append(el("p",L("Нет расчётных сеансов для выбранного компьютера в периоде. Отсутствие наблюдений не доказывает простой.","No estimated sessions for this computer in the selected period. Missing observations do not prove inactivity.")));return}
          renderPollGantt(list,period.usage.sessions,period.days,lang,patch=>onFilter?.(patch),config.widgets.gantt??{},sourceData?.products??[]);
        };td.append(button);tr.append(td,el("td",fmt(item.products.length)));b.append(tr)}t.append(h,b);right.append(t);
      }
      detail.append(left,right);renderConcurrentTimeline(left,plot,concurrentComputerDayPoints(entry),showPoint,en,dayNavigation(entries,entry.date,showDay));
    }
    for(const entry of entries){const th=el("th",entry.date.slice(8,10)+"."+entry.date.slice(5,7));th.dataset.noColumnFilter="true";hr.append(th);const td=el("td"),b=el("button",entry.peak===null?"·":config.widgets.userPeak.showValues?fmt(entry.peak):"","heat-cell");if(entry.date===data.business_day)b.classList.add("heat-preliminary");if(entry.peak===null)b.classList.add("heat-missing");else{paintHeatCell(b,entry.peak,max,config.widgets.userPeak.color,config.widgets.userPeak.textColor)}b.title=entry.date+" · "+(entry.peak===null?L("Нет наблюдений","No observations"):L("Компьютеров: ","Computers: ")+fmt(entry.peak));b.setAttribute("aria-label",b.title);b.dataset.heatDate=entry.date;b.setAttribute("aria-pressed","false");b.onclick=()=>showDay(entry);td.append(b);row.append(td)}head.append(hr);body.append(row);table.append(head,body);wrap.append(table);if(config.widgets.userPeak.showLegend)p.append(heatLegend(lang,max,config.widgets.userPeak.color,config.widgets.userPeak.textColor));p.append(wrap,detail,list);if(entries.length)showDay(entries.reduce((best,x)=>x.peak!==null&&(!best||x.peak>=best.peak)?x:best,null)??entries.at(-1));
  }
  function panel(id,title){
    const w=config.widgets[id],p=panels.get(id);
    p.style.fontSize=w.fontSize+"px";p.style.setProperty?.("--widget-font",w.fontSize+"px");p.style.setProperty?.("--widget-height",w.height+"px");
    const heading=el("h2");if(onChartFilter){const b=el("button",title,"chart-title-filter");b.title=(en?"Filter chart: ":"Фильтр диаграммы: ")+title;b.onclick=()=>onChartFilter(b);heading.append(b)}else heading.textContent=title;const help=el("button","?","report-help-button");help.type="button";help.title=en?"Help: "+title:"Справка: "+title;help.setAttribute("aria-label",help.title);help.onclick=()=>document.dispatchEvent(new CustomEvent("dashspec-help-topic",{detail:id}));heading.append(help);p.append(heading);
    if(["userPeak","trend","ranking","heat","quality","distribution","table","gantt"].includes(id)){
      if(view==="programs"&&onWidgetSettings){const b=el("button","⚙","chart-widget-settings");b.type="button";b.title=(en?"Settings: ":"Настройки: ")+title;b.setAttribute("aria-label",b.title);b.onclick=()=>onWidgetSettings(id);heading.append(b)}
      addFullscreenButton(p,lang,heading);
    }
    if(onConfig&&w.visible){
      let suppressCtrlClick=false;const clear=()=>{if(ctrlGesture?.widget!==id)return;ctrlGesture=null;p.classList.remove?.("ctrl-dragging");ctrlTarget?.classList.remove?.("ctrl-drop-target");ctrlTarget=null};
      const targetAt=e=>{const hit=document.elementFromPoint?.(e.clientX,e.clientY)?.closest?.("[data-widget]");return hit&&grid.contains?.(hit)?hit:null};
      p.addEventListener("pointerdown",e=>{
        if(!e.ctrlKey){suppressCtrlClick=false;return}if(e.button!==0||ctrlGesture||e.target?.closest?.("input,select,textarea,.report-layout-tools,.report-resize-control,.chart-fullscreen"))return;suppressCtrlClick=true;
        e.preventDefault();e.stopPropagation();ctrlGesture={widget:id,pointerId:e.pointerId,x:e.clientX,y:e.clientY};p.setPointerCapture(e.pointerId);p.classList.add("ctrl-dragging")
      },true);
      p.addEventListener("pointermove",e=>{
        if(ctrlGesture?.widget!==id||ctrlGesture.pointerId!==e.pointerId)return;
        if(!e.ctrlKey){clear();return}const hit=targetAt(e);ctrlTarget?.classList.remove?.("ctrl-drop-target");ctrlTarget=hit===p?null:hit;ctrlTarget?.classList.add("ctrl-drop-target")
      });
      p.addEventListener("pointerup",e=>{
        if(ctrlGesture?.widget!==id)return;const target=ctrlDropTarget(ctrlGesture,e,targetAt(e)?.getAttribute("data-widget"));clear();e.preventDefault();e.stopPropagation();
        if(target)onConfig(dropReportWidget(config,view,id,target))
      },true);
      p.addEventListener("pointercancel",clear);p.addEventListener("lostpointercapture",clear);
      p.addEventListener("click",e=>{if(e.target?.closest?.(".report-layout-tools,.report-resize-control,.chart-fullscreen"))return;if(e.ctrlKey||suppressCtrlClick){suppressCtrlClick=false;e.preventDefault();e.stopPropagation()}},true);
    }

    if(onConfig&&layoutEditing.has(view)&&w.visible){
      const tools=el("div",undefined,"report-toolbar report-layout-tools");
      const drag=el("button","↕","report-direct-drag");drag.draggable=true;drag.setAttribute("aria-label",en?"Drag "+title:"Переместить "+title);
      drag.addEventListener("dragstart",e=>{dashboardDrag=id;e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move"});
      drag.addEventListener("dragend",()=>{dashboardDrag=null});
      p.addEventListener("dragover",e=>{if(dashboardDrag)e.preventDefault()});
      p.addEventListener("drop",e=>{if(!dashboardDrag)return;e.preventDefault();const from=dashboardDrag;dashboardDrag=null;onConfig(dropReportWidget(config,view,from,id))});
      tools.append(drag);
      const visible=config.order.filter(x=>config.widgets[x].visible),i=visible.indexOf(id);
      for(const [step,name] of [[-1,en?"Up":"Выше"],[1,en?"Down":"Ниже"]]){
        const b=el("button",name);b.disabled=i+step<0||i+step>=visible.length;b.onclick=()=>onConfig(moveVisibleReportWidget(config,view,id,step));tools.append(b)
      }
      const wide=el("button",w.wide?(en?"Half width":"Половина ширины"):(en?"Full width":"На всю ширину"));wide.onclick=()=>onConfig(toggleReportWidgetWidth(config,view,id));tools.append(wide);
      const resize=el("div",undefined,"report-resize-control"),handle=el("button","↕ "+w.height+" px","report-resize-handle");
      handle.setAttribute("aria-label",(en?"Resize height, drag or use arrow keys: ":"Высота, перетащите или используйте стрелки: ")+w.height+" px");
      let gesture=null;
      const cancel=()=>{if(gesture){if(gesture.target)gesture.target.style[gesture.prop]=gesture.original;gesture=null}handle.textContent="↕ "+w.height+" px";p.style.outline=""};
      handle.addEventListener("pointerdown",e=>{if(gesture||e.button!==0||!Number.isFinite(e.clientY))return;e.preventDefault();const target=p.querySelector?.(".report-canvas, .rank-list, .heat-scroll, .table-wrap"),prop=target?.tagName==="CANVAS"?"height":"maxHeight";
        gesture={id:e.pointerId,y:e.clientY,target,prop,original:target?.style[prop]??""};handle.setPointerCapture(e.pointerId);p.style.outline="1px dashed var(--accent)"});
      handle.addEventListener("pointermove",e=>{if(!gesture||gesture.id!==e.pointerId)return;const next=resizeReportWidget(config,view,id,e.clientY-gesture.y);handle.textContent="↕ "+next.widgets[id].height+" px";if(gesture.target)gesture.target.style[gesture.prop]=next.widgets[id].height+"px"});
      handle.addEventListener("pointerup",e=>{if(!gesture||gesture.id!==e.pointerId)return;const delta=e.clientY-gesture.y;cancel();const next=resizeReportWidget(config,view,id,delta);if(next.widgets[id].height!==w.height)onConfig(next)});
      handle.addEventListener("pointercancel",e=>{if(gesture&&gesture.id===e.pointerId)cancel()});handle.addEventListener("lostpointercapture",e=>{if(gesture&&gesture.id===e.pointerId)cancel()});
      handle.addEventListener("keydown",e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();onConfig(resizeReportWidget(config,view,id,e.key==="ArrowUp"?-20:20))}});
      resize.append(handle);p.append(tools);resizeControls.set(id,resize)
    }
    if(w.annotation)p.append(el("p",w.annotation,"report-note"));return p
  }
  function expandedDetails(panel,headers,rows){
    const section=el("section",undefined,"fullscreen-details");section.hidden=true;
    section.append(el("h3",en?"Chart data — selected period":"Данные диаграммы — выбранный период"));
    const wrap=el("div",undefined,"table-wrap"),table=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody");
    for(const h of headers)hr.append(el("th",h));head.append(hr);table.append(head,body);wrap.append(table);section.append(wrap);panel.append(section);
    panel.addEventListener("dashspec-fullscreen",()=>{section.hidden=!panel.classList.contains("chart-expanded");if(section.hidden){body.replaceChildren();return}body.replaceChildren(...rows().map(values=>{const tr=el("tr");for(const v of values)tr.append(el("td",typeof v==="number"?fmt(v):String(v??"—")));return tr}))});
  }
  function repaintCanvas(a,p,id,paint){
    const draw=()=>{if(!a.c.isConnected)return;const expanded=p.classList.contains("chart-expanded"),dpr=window.devicePixelRatio||1;a.width=Math.max(240,Math.floor(a.c.clientWidth));a.height=expanded?Math.max(240,Math.floor(a.c.clientHeight)):config.widgets[id].height;a.c.width=Math.round(a.width*dpr);a.c.height=Math.round(a.height*dpr);a.ctx.scale(dpr,dpr);a.ctx.font=config.widgets[id].fontSize+"px system-ui";paint()};
    draw();p.addEventListener("dashspec-fullscreen",()=>requestAnimationFrame(draw));if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(()=>{if(a.c.isConnected)draw();else observer.disconnect()});observer.observe(a.c)}
  }
  function canvas(p,name,id){
    const {height,fontSize,color}=config.widgets[id];
    const c=el("canvas",undefined,"report-canvas");c.style.height=height+"px";c.setAttribute("role","img");c.setAttribute("aria-label",name);p.append(c);
    const width=Math.max(240,Math.floor(c.clientWidth)),dpr=window.devicePixelRatio||1;c.width=width*dpr;c.height=height*dpr;
    const ctx=c.getContext("2d");ctx.scale(dpr,dpr);
    const css=getComputedStyle(document.documentElement);ctx.font=fontSize+"px system-ui";return {c,ctx,width,height,fg:css.getPropertyValue("--muted").trim(),line:css.getPropertyValue("--line").trim(),accent:color};
  }
  if(view==="computers"&&config.widgets.userPeak){const peak=panel("userPeak",en?"Peak concurrent computers by day":"Максимум одновременно работающих компьютеров по дням");if(m.poll)renderComputerPeak(peak);else peak.append(el("p",en?"POLL observations required":"Необходимы наблюдения POLL"))}
  if(view==="users"&&config.widgets.userPeak){const peak=panel("userPeak",en?"Peak concurrent users by day":"Максимум одновременно работающих пользователей по дням");if(m.poll){renderUserPeak(peak);const long=el("section",undefined,"long-user-sessions");long.append(el("h3",en?"Observed uninterrupted estimated sessions over 24 hours":"Наблюдаемые непрерывные расчётные сеансы ПО более 24 часов"),el("p",en?"Only consecutive five-minute positive observations are counted. Missing polls break a session; this does not prove the application was open between polls.":"Учитываются только последовательные положительные пятиминутные наблюдения. Пропуск опроса разрывает сеанс; это не доказывает, что приложение оставалось открытым между опросами."));const table=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody");for(const name of (en?["User","Software","Computer","Start UTC","End UTC","Hours"]:["Пользователь","ПО","Компьютер","Начало UTC","Окончание UTC","Часы"]))hr.append(el("th",name));head.append(hr);for(const session of m.usage.sessions.filter(s=>s.minutes>1440)){const [product,user,device]=JSON.parse(session.identity),row=el("tr");for(const v of [user,product,device,session.start,session.end,fmt(session.minutes/60)])row.append(el("td",v));body.append(row)}table.append(head,body);long.append(table);if(!body.children.length)long.append(el("p",en?"No observed continuous sessions over 24 hours":"Непрерывные расчётные сеансы более 24 часов не обнаружены"));peak.append(long)}else peak.append(el("p",en?"POLL observations required":"Необходимы наблюдения POLL"))}
  const trend=panel("trend",(hours?(view==="users"?(en?"Estimated user time without overlap":"Расчётное время пользователей без наложений"):(en?"Estimated software-device time":"Расчётное время ПО на ПК")):measureLabels[config.widgets.trend.metric])+" · "+(trendUnit??m.unit)),toolbar=el("div",undefined,"report-toolbar"),rangeText=el("span",f.from+" — "+f.to,"report-range");
  toolbar.append(rangeText);
  const zoomActions={in:()=>redraw(zoomRange(base.days.length,range,.5,1)),out:()=>redraw(zoomRange(base.days.length,range,.5,-1)),reset:()=>redraw([0,base.days.length-1])};for(const id of config.elements.zoomOrder){if(!config.elements.zoom[id].visible)continue;const z=config.elements.zoom[id],b=el("button",(en?z.titleEn:z.titleRu)||({in:"+",out:"−"}[id]||t(id)));b.style.fontSize=z.fontSize+"px";if(z.color)b.style.color=z.color;if(z.minWidth)b.style.minWidth=z.minWidth+"px";b.setAttribute("aria-label",t(id));b.title=t(id);b.onclick=zoomActions[id];toolbar.append(b)}
  trend.append(toolbar);const a=canvas(trend,t("trend"),"trend"),{c,ctx,fg,line,accent}=a;let w=a.width,h=a.height;
  const trendStyle=config.widgets.trend,multiple=trendStyle.type==="multi-line",series=multiple?reportTrendSeries(base,range):[];
  const colors=[accent,"#e6a04c","#8b83e4","#58a778"];
  let left=48,right=w-15,top=22,bottom=h-45,plotW=right-left,plotH=bottom-top;const peak=trendUnit==="%"?100:Math.max(1,...(multiple?series.flatMap(s=>s.points):m.trend).map(x=>measure(x)??0)),x=i=>left+plotW*(m.trend.length===1?.5:i/(m.trend.length-1)),y=v=>bottom-plotH*v/peak;
  function paintTrend(){const expanded=trend.classList.contains("chart-expanded");w=Math.max(240,Math.floor(c.clientWidth));h=expanded?Math.max(240,Math.floor(c.clientHeight)):a.height;const dpr=window.devicePixelRatio||1;c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);ctx.scale(dpr,dpr);ctx.font=config.widgets.trend.fontSize+"px system-ui";right=w-15;bottom=h-45;plotW=right-left;plotH=bottom-top;const ticks=Math.max(4,Math.min(16,Math.floor(plotH/42)));ctx.fillStyle=fg;ctx.strokeStyle=line;for(let i=0;i<=ticks;i++){let yy=bottom-plotH*i/ticks;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);if(trendStyle.showGrid)ctx.stroke();if(trendStyle.showAxes)ctx.fillText(fmt(peak*i/ticks),2,yy+4)}
  ctx.strokeStyle=accent;ctx.lineWidth=2;
  if(multiple){
    for(const [j,s] of series.entries()){
      ctx.strokeStyle=colors[j];ctx.fillStyle=colors[j];let started=false;ctx.beginPath();
      s.points.forEach((d,i)=>{if(measure(d)===null){started=false;return}if(started)ctx.lineTo(x(i),y(measure(d)));else ctx.moveTo(x(i),y(measure(d)));started=true});ctx.stroke();
      s.points.forEach((d,i)=>{if(measure(d)!==null){ctx.beginPath();ctx.arc(x(i),y(measure(d)),d.provisional?4:2.5,0,Math.PI*2);if(d.provisional)ctx.stroke();else ctx.fill();if(trendStyle.showValues){ctx.fillText(fmt(measure(d)),Math.max(left,x(i)-8),Math.max(12,y(measure(d))-6))}}});
    }
  }else if(trendStyle.type==="column"){
    const bw=Math.min(32,plotW/Math.max(1,m.trend.length)*.65);
    m.trend.forEach((d,i)=>{if(measure(d)!==null){ctx.fillStyle=d.provisional?"#eab35b":accent;const xx=Math.max(left,Math.min(right-bw,x(i)-bw/2));ctx.fillRect(xx,y(measure(d)),bw,Math.max(1,bottom-y(measure(d))))}});
  }else{
    let segment=[];
    const flush=()=>{if(!segment.length)return;ctx.beginPath();segment.forEach(([xx,yy],i)=>i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy));ctx.stroke();
      if(trendStyle.type==="area"){ctx.lineTo(segment.at(-1)[0],bottom);ctx.lineTo(segment[0][0],bottom);ctx.closePath();ctx.fillStyle=accent+"44";ctx.fill()}segment=[]};
    m.trend.forEach((d,i)=>{if(measure(d)===null)flush();else segment.push([x(i),y(measure(d))])});flush()
  }
  ctx.fillStyle=fg;if(trendStyle.showAxes){ctx.fillText(trendStyle.yLabel||(trendUnit??m.unit),left,12);ctx.fillText(trendStyle.xLabel||t("date"),left,h-4)}
  m.trend.forEach((d,i)=>{if(measure(d)!==null&&!multiple&&trendStyle.type!=="column"){ctx.beginPath();ctx.arc(x(i),y(measure(d)),2.6,0,Math.PI*2);ctx.fillStyle=d.provisional?"#eab35b":accent;ctx.fill()}if(trendStyle.showValues&&!multiple&&measure(d)!==null)ctx.fillText(fmt(measure(d)),Math.max(left,x(i)-8),Math.max(12,y(measure(d))-6));if(trendStyle.showAxes&&(i%Math.max(1,Math.ceil(m.trend.length/Math.max(2,Math.floor(plotW/65))))===0||i===m.trend.length-1)){ctx.fillStyle=fg;ctx.fillText(d.date.slice(8,10)+"."+d.date.slice(5,7),Math.min(right-28,x(i)-12),bottom+16)}});
  }
  const selection=el("div",undefined,"report-brush");selection.hidden=true;const holder=el("div",undefined,"report-plot");c.replaceWith(holder);holder.append(c,selection);paintTrend();trend.addEventListener("dashspec-fullscreen",()=>requestAnimationFrame(paintTrend));if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(()=>{if(c.isConnected)paintTrend();else observer.disconnect()});observer.observe(holder)}
  let drag=null;const fraction=e=>Math.max(0,Math.min(1,(e.clientX-c.getBoundingClientRect().left-left)/plotW));
  c.tabIndex=0;c.style.touchAction="none";
  c.addEventListener("wheel",e=>{if(!e.ctrlKey||e.deltaY===0)return;e.preventDefault();if(e.deltaY!==0)redraw(zoomRange(base.days.length,range,fraction(e),e.deltaY<0?1:-1))},{passive:false});
  c.addEventListener("pointerdown",e=>{if(e.button!==0||e.ctrlKey)return;drag={fraction:fraction(e),x:e.clientX};selection.hidden=false;selection.style.left=(left+plotW*drag.fraction)+"px";selection.style.width="0px";c.setPointerCapture(e.pointerId)});
  c.addEventListener("pointerup",e=>{if(!drag)return;const start=drag;drag=null;selection.hidden=true;if(Math.abs(e.clientX-start.x)>6)redraw(brushedRange(range,start.fraction,fraction(e)))});
  c.addEventListener("pointercancel",()=>{drag=null;selection.hidden=true});
  c.addEventListener("pointermove",e=>{if(drag){const a=drag.fraction,b=fraction(e);selection.style.left=(left+plotW*Math.min(a,b))+"px";selection.style.width=(plotW*Math.abs(a-b))+"px"}const d=m.trend[Math.round(fraction(e)*(m.trend.length-1))];c.title=multiple?d.date+" · "+series.map(s=>{const p=s.points[Math.round(fraction(e)*(m.trend.length-1))];return s.name+": "+fmt(measure(p))+" ("+p.known+"/"+p.count+")"+(p.provisional?" ◇":"")}).join(" · "):d.date+": "+fmt(measure(d))+" · "+t("known")+" "+d.known+"/"+d.count});
  c.addEventListener("keydown",e=>{if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();redraw(zoomRange(base.days.length,range,.5,e.key==="-"?-1:1))}else if(e.key==="Escape"&&!chartFullscreenActive())redraw([0,base.days.length-1])});
  expandedDetails(trend,[t("date"),...(multiple?series.map(s=>s.name):[t("value")]),t("known"),t("count")],()=>m.trend.map((d,i)=>[d.date,...(multiple?series.map(s=>measure(s.points[i])):[measure(d)]),d.known,d.count]));
  trend.append(el("small",t("zoom")));
  if(trendUnit==="%")trend.append(el("small",en?"Percent of received rows or known samples, not time utilization or coverage of absent observations.":"Процент полученных строк или известных записей опроса; не доля времени работы и не охват отсутствующих наблюдений."));
  const filterKey={product_id:"product",user_id:"user",device_id:"device"}[m.dimension];
  if(multiple&&trendStyle.showLegend){
    const legend=el("div",undefined,"report-toolbar");series.forEach((s,i)=>{
      const b=el("button",s.name,"report-series");b.style.borderColor=colors[i];b.setAttribute("aria-label",s.name+" · "+t("click"));b.onclick=()=>onFilter({[filterKey]:s.name,from:f.from,to:f.to});legend.append(b)
    });trend.append(legend,el("small",lang==="en"?"Top 4 groups in the original filtered range, chosen measure, no summed sources; open marker = provisional.":"4 ведущие группы в исходном фильтре; выбранный показатель, без суммирования источников; полый маркер — предварительность."));
  }
  const rank=panel("ranking",content.ranking+" · "+displayUnit),rankList=el("div",undefined,"rank-list"),max=Math.max(1,...m.groups.map(g=>rankValue(g)??0));
  for(const g of (view==="programs"?m.groups:m.groups.slice(0,10))){
    const b=el("button",undefined,"rank-row");b.append(el("span",g.name,"rank-label"));const track=el("span",undefined,"rank-track"),bar=el("span",undefined,"rank-bar");bar.style.width=((rankValue(g)??0)/max*100)+"%";bar.style.background=config.widgets.ranking.color;if(config.widgets.ranking.type==="dot"){bar.classList.add("rank-dot");bar.style.left="calc("+((rankValue(g)??0)/max*100)+"% + "+(4-8*(rankValue(g)??0)/max)+"px)";bar.style.width="8px"}if(rankValue(g)!==null)track.append(bar);b.append(track);if(config.widgets.ranking.showValues)b.append(el("strong",fmt(rankValue(g))));b.title=g.name+" · "+fmt(rankValue(g))+" · "+t("provisionalCount")+": "+g.provisional;b.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});rankList.append(b);
  }
  expandedDetails(rank,[content.group,t("value"),t("known"),t("count")],()=>m.groups.map(g=>[g.name,rankValue(g),g.known,g.count]));
  if(view==="programs")rank.classList.add("program-ranking-match");
  if(!m.groups.length)rankList.append(el("p",t("empty")));rank.append(rankList,el("small",t("click")+" · "+t("provisionalCount")+": "+m.total.provisional));
  const heat=panel("heat",content.heat+" · "+heatLabel),scroll=el("div",undefined,"heat-scroll"),table=el("table",undefined,"report-matrix"),thead=el("thead"),hr=el("tr");table.setAttribute("data-filter-scope","date-matrix:"+f.from+":"+f.to);if(concurrentHeat){const th=el("th","Max","heat-max-header");table.classList.add("compact-program-heat");th.dataset.noColumnFilter="true";th.title=en?"Maximum observed concurrent presence in selected period, not confirmed license demand":"Максимум наблюдаемого одновременного присутствия за выбранный период; не подтверждённое число лицензий";hr.append(th)}hr.append(el("th",content.group));
  for(const d of m.days){const th=el("th",d.slice(8,10)+"."+d.slice(5,7));th.title=d;th.dataset.noColumnFilter="true";hr.append(th)}thead.append(hr);table.append(thead);
  const computerDetail=el("section",undefined,"concurrent-detail");
  function showComputer(device,product,date,button){
    for(const old of heat.querySelectorAll("[aria-pressed=true]"))old.setAttribute("aria-pressed","false");button.setAttribute("aria-pressed","true");
    computerDetail.replaceChildren();const L=(ru,enText)=>en?enText:ru;
    const scope={...f,device,product:product||f.product,from:f.from,to:f.to},entries=concurrentUsersByDay(data,scope);
    const select=el("select");select.setAttribute("aria-label",L("Дата UTC","UTC date"));for(const entry of entries){const o=el("option",entry.date.slice(8,10)+"."+entry.date.slice(5,7)+" · "+fmt(entry.peak));o.value=entry.date;select.append(o)}
    select.value=date||entries.findLast(x=>x.peak!==null)?.date||entries.at(-1)?.date;
    const detail=el("div",undefined,"concurrent-users-detail");computerDetail.append(el("h3",device+" · "+(product||L("Все выбранные ПО","All selected software"))),select,detail);
    function draw(){detail.replaceChildren();const entry=entries.find(x=>x.date===select.value);if(!entry)return;if(date){for(const b of heat.querySelectorAll("button[data-heat-group]"))b.setAttribute("aria-pressed",String(b.dataset.heatGroup===device&&b.dataset.heatDate===entry.date))}const left=el("div"),right=el("div",undefined,"concurrent-user-list"),plot=el("div",undefined,"concurrent-user-plot"),points=concurrentUserDayPoints(entry);
      left.append(el("p",L("Пик пользователей: ","Peak users: ")+fmt(entry.peak)),plot);
      function show(point){right.replaceChildren(el("h3",(point.time.slice(0,10)!==entry.date?"24:00":point.time.slice(11,16))+" UTC"),el("p",point.count===null?L("Нет наблюдений","No observations"):L("Пользователей: ","Users: ")+point.count));const table=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody");hr.append(el("th",L("Пользователь","User")));head.append(hr);for(const user of point.users){const row=el("tr");row.append(el("td",user));body.append(row)}table.append(head,body);right.append(table)}
      renderConcurrentTimeline(left,plot,points,show,en,dayNavigation(entries,entry.date,next=>{select.value=next.date;draw()}));detail.append(left,right);
    }select.onchange=draw;draw();
  }
  const body=el("tbody"),heatMax=Math.max(0,...m.matrix.flatMap(g=>g.cells.map(c=>dailyHeatValue(c)??0)));
  for(const g of m.matrix){const r=el("tr"),th=el("th",g.name);if(concurrentHeat){const max=periodConcurrentPeak(g.cells);const cell=el("td",max===null?"·":fmt(max),"heat-period-max");r.append(cell)}r.append(th);g.cells.forEach((v,i)=>{const td=el("td"),b=el("button",dailyHeatValue(v)===null?"·":config.widgets.heat.showValues?fmt(dailyHeatValue(v)):"","heat-cell");paintHeatCell(b,dailyHeatValue(v),heatMax,config.widgets.heat.color,config.widgets.heat.textColor);if(v.provisional)b.classList.add("heat-preliminary");
    b.dataset.heatGroup=g.name;b.dataset.heatDate=m.days[i];b.setAttribute("aria-pressed","false");b.title=g.name+" · "+m.days[i]+" · "+fmt(dailyHeatValue(v))+" · "+t("known")+" "+v.known+"/"+v.count+(v.provisional?" · "+t("provisionalCount")+": "+v.provisional:"");b.setAttribute("aria-label",b.title);b.disabled=!concurrentHeat&&!v.count;b.onclick=()=>view==="computers"&&m.poll?showComputer(g.name,null,m.days[i],b):concurrentHeat?showConcurrent(g.name,m.days[i],b):onFilter({[filterKey]:g.name,from:m.days[i],to:m.days[i]});td.append(b);r.append(td)});body.append(r)}
  table.append(body);scroll.append(table);if(config.widgets.heat.heightMode==="rows"){const fit=()=>{if(!scroll.isConnected)return;const rows=[...body.rows].filter(r=>r.getClientRects().length);const last=rows[Math.min(config.widgets.heat.visibleRows,rows.length)-1];const height=last?last.getBoundingClientRect().bottom-table.getBoundingClientRect().top:thead.getBoundingClientRect().height;const scrollbar=Math.max(0,scroll.offsetHeight-scroll.clientHeight);if(height>0)scroll.style.maxHeight=Math.ceil(height+scrollbar+2)+"px"};requestAnimationFrame(fit);document.fonts?.ready.then(fit)}if(config.widgets.heat.showLegend)heat.append(heatLegend(lang,heatMax,config.widgets.heat.color,config.widgets.heat.textColor));heat.append(scroll,el("small",concurrentHeat?(en?"Click a cell for five-minute detail; missing observations are unknown.":"Нажмите ячейку для детализации с шагом 5 минут; пропуски — неизвестно."):t("top")+" · "+t("click")+" · "+t("missing")+": ·"+" · "+t("provisionalCount")+": ◇ · "+(en?"Sessions clipped to selected period":"Сеансы ограничены выбранным периодом")));
  const concurrentDetail=el("section",undefined,"concurrent-detail");
  function showConcurrent(product,date,button){
    for(const old of body.querySelectorAll("[aria-pressed=true]"))old.setAttribute("aria-pressed","false");
     const selectedCell=button||[...body.querySelectorAll("button[data-heat-group]")].find(b=>b.dataset.heatGroup===product&&b.dataset.heatDate===date);if(selectedCell){selectedCell.setAttribute("aria-pressed","true");selectedCell.scrollIntoView?.({block:"nearest",inline:"nearest"});const selectedRow=selectedCell.closest("tr");if(selectedRow){for(const old of body.querySelectorAll("tr.linked-selection-active")){old.classList.remove("linked-selection-active");old.setAttribute("aria-selected","false")}selectedRow.classList.add("linked-selection-active");selectedRow.setAttribute("aria-selected","true")}}
     const d=dailyConcurrentPresence(data,f,product,date);concurrentDetail.replaceChildren();
     const heading=el("div",undefined,"program-peak-heading"),dateIndex=m.days.indexOf(date),nav=el("div",undefined,"program-day-navigation"),previous=el("button","‹","program-day-nav-button"),next=el("button","›","program-day-nav-button");previous.type=next.type="button";previous.title=en?"Previous day":"Предыдущий день";next.title=en?"Next day":"Следующий день";previous.setAttribute("aria-label",previous.title);next.setAttribute("aria-label",next.title);previous.disabled=dateIndex<=0;next.disabled=dateIndex<0||dateIndex>=m.days.length-1;previous.onclick=()=>{if(dateIndex>0)showConcurrent(product,m.days[dateIndex-1])};next.onclick=()=>{if(dateIndex>=0&&dateIndex<m.days.length-1)showConcurrent(product,m.days[dateIndex+1])};nav.append(previous,next);heading.append(el("h3",product+" · "+date.slice(8,10)+"."+date.slice(5,7)),el("span",(en?"Observed peak: ":"Наблюдаемый пик: ")+fmt(d.peak)+" · "+(en?"Observed slots: ":"Интервалов с данными: ")+d.observed+"/288"),nav);
    const detail=el("div",undefined,"concurrent-users-detail program-concurrent-detail"),left=el("div"),right=el("div",undefined,"concurrent-user-list"),plot=el("div",undefined,"concurrent-user-plot"),ganttDetail=el("section",undefined,"program-day-gantt");
    left.append(heading);
    function showProgramGantt(name){ganttDetail.replaceChildren(el("h3",name+" · "+date.slice(8,10)+"."+date.slice(5,7)));const sessions=m.usage.sessions.filter(s=>JSON.parse(s.identity)[0]===name);renderPollGantt(ganttDetail,sessions,[date],lang,()=>{},config.widgets.gantt,sourceData?.products??[]);}
    const time=p=>p.time.slice(0,10)!==date?"24:00":p.time.slice(11,16);
    function show(p){right.replaceChildren(el("h3",time(p)+" UTC · "+(en?"Observed software":"Наблюдаемое ПО")));if(p.software===null){right.append(el("p",en?"No observations":"Нет наблюдений"));return}const table=el("table"),head=el("thead"),hr=el("tr"),tb=el("tbody");hr.append(el("th",en?"Software":"Программа"),el("th",en?"Presences":"Одновременно"));head.append(hr);for(const [name,count] of p.software){const row=el("tr");const td=el("td"),link=el("button",name,"user-history-link");link.onclick=()=>showProgramGantt(name);td.append(link);row.append(td,el("td",fmt(count)));if(name===product)row.className="concurrent-peak";tb.append(row)}table.append(head,tb);right.append(table);if(!p.software.length)right.append(el("p",en?"No positive observations":"Нет положительных наблюдений"))}
    renderConcurrentTimeline(left,plot,d.points,show,en,{can:delta=>delta<0?!previous.disabled:!next.disabled,move:delta=>delta<0?previous.onclick():next.onclick()},heat);detail.append(left,right);concurrentDetail.append(detail,ganttDetail);
  }
  if(concurrentHeat){heat.append(concurrentDetail);if(m.matrix.length&&m.days.length){let best=null;for(const g of m.matrix)g.cells.forEach((cell,i)=>{const v=dailyHeatValue(cell);if(v!==null&&(!best||v>best.value))best={product:g.name,date:m.days[i],value:v}});if(best)showConcurrent(best.product,best.date,null)}}
  if(view==="programs"){
    const section=el("section",undefined,"license-forecast"),heading=el("h2",en?"License demand forecast":"Прогноз потребности в лицензиях");const forecastHead=el("div",undefined,"license-forecast-head");forecastHead.append(heading);section.append(forecastHead);
    const threshold=el("select");for(const n of [1,2,3,5,10]){const option=el("option",String(n));option.value=String(n);threshold.append(option)}
    let fullDays=2;try{const saved=Number(localStorage.getItem("dashspec.licenseForecast.fullDays"));if([1,2,3,5,10].includes(saved))fullDays=saved}catch{}threshold.value=String(fullDays);
    const setting=el("label",en?"Days at 100% capacity for +5% reserve":"Дней при загрузке 100% для резерва +5%");setting.append(threshold);const controls=el("div",undefined,"license-forecast-controls");controls.append(setting);forecastHead.append(controls);
    const end=data.business_day,startDate=new Date(end+"T00:00:00Z");startDate.setUTCDate(startDate.getUTCDate()-364);const start=startDate.toISOString().slice(0,10);
    const annual=buildReport(data,{...filters,channel:"POLL",product:"",user:"",device:"",from:start,to:end},"programs");
    const table=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody"),wrap=el("div",undefined,"table-wrap");table.setAttribute("data-forecast-no-header-filters","true");
    const labels=en?["Software","Annual max","Calc. demand","Purchased","For support","Additional · actual","Additional · forecast","Monthly rental","Peak utilization, %","100% days","Active days","Last use","Trend, %","P95 daily peak","Mean peak","Observed days, %","Free seats","Observed idle days","Recommendation"]:["Программа","Max за год","Расчёт потр.","Закуплено","Кол-во для ТП","докупить · факт","Докупить · прогноз","Аренда на месяц","Пик загрузки, %","Дней 100%","Активных дней","Последнее использование","Тренд, %","P95 дневных пиков","Средний пик","Покрытие дней, %","Свободно при пике","Дней без использования","Рекомендация"];
    const forecastKeys=["product","annualMax","forecast","purchased","supportDue","actualGap","forecastGap","rental","utilization","saturatedDays","activeDays","lastDate","trend","p95","meanPeak","coverage","freeSeats","idleDays","recommendation","uniqueUsers"];
    const defaults=forecastKeys.slice();let forecastOrder=defaults.slice(),visible=new Set(defaults);
    try{const saved=JSON.parse(localStorage.getItem("dashspec.licenseForecast.columns.v1"));if(Array.isArray(saved?.order)&&saved.order.length===defaults.length&&defaults.every(k=>saved.order.includes(k)))forecastOrder=saved.order;if(Array.isArray(saved?.visible))visible=new Set(saved.visible.filter(k=>defaults.includes(k)))}catch{}
    visible.add("product");forecastOrder=["product",...forecastOrder.filter(k=>k!=="product")];
    const names=Object.fromEntries(forecastKeys.map((k,i)=>[k,labels[i]??(k==="uniqueUsers"?(en?"Unique users":"Уникальных пользователей"):k)]));
    let bands=[50,80,95,100];try{const saved=JSON.parse(localStorage.getItem("dashspec.licenseForecast.bands.v1"));if(Array.isArray(saved)&&saved.length===4&&saved.every((v,i)=>Number.isInteger(v)&&v>0&&v<=1000&&(!i||v>saved[i-1])))bands=saved}catch{}
    const bandSettings=el("details",undefined,"forecast-column-settings"),bandSummary=el("summary",en?"Load thresholds":"Пороги загрузки");bandSettings.append(bandSummary);const bandInputs=bands.map((v,i)=>{const label=el("label", (en?["Normal","High","Risk","Full"]:["Нормальная","Высокая","Риск","Полная"])[i]),input=el("input");input.type="number";input.min="1";input.max="1000";input.value=String(v);label.append(input);bandSettings.append(label);return input});const bandSave=el("button",en?"Apply":"Применить"),bandReset=el("button",en?"Reset":"Сброс"),bandMessage=el("small");bandSave.onclick=()=>{const v=bandInputs.map(x=>Number(x.value));if(!v.every((n,i)=>Number.isInteger(n)&&n>0&&n<=1000&&(!i||n>v[i-1]))){bandMessage.textContent=en?"Enter strictly increasing thresholds":"Введите возрастающие целые пороги";return}bands=v;try{localStorage.setItem("dashspec.licenseForecast.bands.v1",JSON.stringify(v))}catch{}bandMessage.textContent="";draw()};bandReset.onclick=()=>{[50,80,95,100].forEach((v,i)=>bandInputs[i].value=String(v));bandSave.click()};bandSettings.append(bandSave,bandReset,bandMessage);controls.append(bandSettings);
    const prefs=el("details",undefined,"forecast-column-settings"),summary=el("summary",en?"Columns and order":"Столбцы и порядок");prefs.append(summary);const prefRows=el("div",undefined,"forecast-column-list");prefs.append(prefRows);
    const persist=()=>{try{localStorage.setItem("dashspec.licenseForecast.columns.v1",JSON.stringify({order:forecastOrder,visible:[...visible]}))}catch{}};
    const renderPrefs=()=>{prefRows.replaceChildren();for(const key of forecastOrder){const row=el("div",undefined,"forecast-column-option"),check=el("input");check.type="checkbox";check.checked=visible.has(key);check.disabled=key==="product";check.onchange=()=>{if(check.checked)visible.add(key);else if(key!=="product")visible.delete(key);persist();draw()};row.append(check,el("span",names[key]));for(const [label,delta] of [[en?"↑":"↑",-1],[en?"↓":"↓",1]]){const btn=el("button",label);btn.type="button";btn.disabled=key==="product"||forecastOrder.indexOf(key)+(delta)<1||forecastOrder.indexOf(key)+delta>=forecastOrder.length;btn.onclick=()=>{const i=forecastOrder.indexOf(key),j=i+delta;[forecastOrder[i],forecastOrder[j]]=[forecastOrder[j],forecastOrder[i]];persist();renderPrefs();draw()};row.append(btn)}prefRows.append(row)}};
    const resetCols=el("button",en?"Reset columns":"По умолчанию");resetCols.type="button";resetCols.onclick=()=>{forecastOrder=defaults.slice();visible=new Set(defaults);persist();renderPrefs();draw()};prefs.append(resetCols);controls.append(prefs);
    const header=()=>{hr.replaceChildren();for(const key of forecastOrder.filter(k=>visible.has(k))){const th=el("th",names[key]);th.dataset.noColumnFilter="true";hr.append(th)}};
    header();head.append(hr);table.append(head,body);wrap.append(table);section.append(wrap);renderPrefs();
    const recommendations=en?{"unknown":"No data","review-purchase":"Review purchase","review-data":"Check coverage","review-rental":"Review rental","review-optimization":"Review optimization","retain":"Retain"}:{"unknown":"Нет данных","review-purchase":"Проверить закупку","review-data":"Проверить полноту","review-rental":"Рассмотреть аренду","review-optimization":"Оптимизация","retain":"Сохранить"};
    const valuesFor=item=>[item.product,item.annualMax,item.forecast,item.purchased,item.supportDue,item.actualGap,item.forecastGap,item.rentalRecommended?(item.rentalConfidence==="complete"?(en?"Recommended":"Рекомендовано"):(en?"Check coverage":"Проверить полноту")):"—",item.annualMax!==null&&item.purchased>0?Math.round(100*item.annualMax/item.purchased):null,item.saturatedDays,item.observedDays?item.activeDays:null,item.lastDate??"—",item.trend===null?null:Math.round(item.trend*100),item.p95,item.meanPeak===null?null:Math.round(item.meanPeak),Math.round(item.coverage*100),item.freeSeats,item.idleDays,recommendations[item.recommendation],(uniqueUsers.get(item.product)?.size??null)];
    const uniqueUsers=new Map();for(const r of sourceData?.processes??[]){if(r.product&&r.user&&r.time&&Date.parse(r.time)>=Date.parse(start+"T00:00:00Z")&&Date.parse(r.time)<=Date.parse(end+"T23:59:59Z")){if(!uniqueUsers.has(r.product))uniqueUsers.set(r.product,new Set());uniqueUsers.get(r.product).add(r.user)}}
    const forecastCache=new Map();let exportRows=[],allRows=[];const draw=()=>{if(!forecastCache.has(fullDays))forecastCache.set(fullDays,licenseForecast(annual,{products:sourceData?.products??createSourceCatalog()},end,fullDays));const rows=forecastCache.get(fullDays);allRows=rows.map(valuesFor);const shown=forecastOrder.map((k)=>defaults.indexOf(k)).filter((i)=>visible.has(forecastKeys[i]));exportRows=allRows.map(r=>shown.map(i=>r[i]));header();body.replaceChildren();for(const [rowIndex,item] of rows.entries()){
      const tr=el("tr"),values=valuesFor(item);
      for(const key of forecastOrder.filter(k=>visible.has(k))){const index=forecastKeys.indexOf(key),value=values[index],td=el("td",value===null?"0*":typeof value==="number"?Math.round(value).toLocaleString(en?"en-US":"ru-RU"):String(value));if(typeof value==="number"||value===null)td.classList.add("num");if(value===null)td.title=en?"Unknown, not a confirmed zero":"Нет данных, не подтверждённый ноль";if(key==="utilization"&&value!==null)td.dataset.utilization=value>=bands[3]?"full":value>=bands[2]?"risk":value>=bands[1]?"high":value<bands[0]?"low":"normal";tr.append(td)}
      tr.title=(en?"100% capacity days: ":"Дней при 100% загрузке: ")+(item.saturatedDays??"—")+" / "+item.observedDays+" · "+(en?"six-month trend: ":"тренд за полугодие: ")+(item.trend===null?"—":fmt(item.trend*100)+"%")+(item.overCapacity?(en?" · OVER PURCHASED":" · ПРЕВЫШЕНА ЗАКУПКА"):"")+" · "+(en?"provisional peak excluded: ":"предварительный пик исключён: ")+(item.provisionalPeak??"—")+" · "+(en?"first/last usage: ":"первое/последнее использование: ")+(item.firstDate??"—")+" / "+(item.lastDate??"—");body.append(tr)
    }};
    const copy=el("button",en?"Copy":"Копировать"),xlsx=el("button","XLSX"),notice=el("span");notice.setAttribute("role","status");controls.append(copy,xlsx);addFullscreenButton(section,lang,controls);notice.className="license-forecast-notice";section.insertBefore(notice,wrap);copy.onclick=async()=>{try{await navigator.clipboard.writeText(forecastTsv(forecastOrder.filter(k=>visible.has(k)).map(k=>names[k]),exportRows));notice.textContent=en?"Copied":"Скопировано"}catch{notice.textContent=en?"Clipboard unavailable; use XLSX":"Буфер недоступен; используйте XLSX"}};xlsx.onclick=()=>{try{downloadForecastXlsx(forecastOrder.filter(k=>visible.has(k)).map(k=>names[k]),exportRows,[[en?"Period":"Период",start+" — "+end],[en?"Saturation days":"Дней насыщения",fullDays],[en?"Unknown":"Нет данных",en?"Blank cell, not zero":"Пустая ячейка, не ноль"]]);notice.textContent=""}catch(e){notice.textContent=String(e.message)}};threshold.onchange=()=>{fullDays=Number(threshold.value);try{localStorage.setItem("dashspec.licenseForecast.fullDays",String(fullDays))}catch{}draw()};draw();
    section.append(el("small",(en?"Period: 365 days: ":"Период: 365 дней: ")+start+" — "+end+". "+(en?"POLL presence is not proof of license checkout. Provisional peaks are excluded; incomplete half-year data may prevent a forecast. Purchased seats and support counts in this demonstration are synthetic, not actual contracts or invoices.":"POLL показывает присутствие, а не подтверждённую выдачу лицензий. Предварительные пики исключены; при недостаточной истории прогноз может быть неизвестен. Закупки и количество для ТП в демонстрации — синтетические значения, не реальные договоры или счета.")));section.append(el("small",en?"0* = unknown, not a confirmed zero.":"0* — нет данных, не подтверждённый ноль. P95 и средний пик рассчитаны по зрелым дневным пикам; покрытие — доля дней с наблюдениями, не полнота пятиминутных интервалов."));if(config.widgets.heat.visible)heat.append(section);else{section.style.gridColumn="1 / -1";grid.append(section)}
  }
  if(m.crossMatrix){
    const cross=m.crossMatrix,crossKey={product_id:"product",user_id:"user"}[cross.dimension];
    const caption=el("h3",view==="programs"?(en?"Software × users":"ПО × пользователи"):view==="users"?(en?"Users × software":"Пользователи × ПО"):(en?"Computers × software":"Компьютеры × ПО"));
    const cs=el("div",undefined,"heat-scroll"),ct=el("table",undefined,"report-matrix cross-matrix"),ch=el("thead"),cr=el("tr");ct.setAttribute("data-filter-scope","identity-matrix:"+JSON.stringify(cross.columns));cr.append(el("th",content.group));for(const name of cross.columns)cr.append(el("th",name));if(view==="computers")for(const th of cr.children)th.dataset.noColumnFilter="true";ch.append(cr);ct.append(ch);
    const crossValue=heatValue;
    const cb=el("tbody"),scale=Math.max(0,...cross.rows.flatMap(r=>r.cells.map(c=>crossValue(c)??0)));
    for(const row of cross.rows){const tr=el("tr");if(dimensionValues(f[filterKey]).includes(row.name)){tr.classList.add("linked-selection-active");tr.setAttribute("aria-selected","true")}tr.append(el("th",row.name));row.cells.forEach((cell,i)=>{
      const td=el("td"),b=el("button",crossValue(cell)===null?"·":config.widgets.heat.showValues?fmt(crossValue(cell)):"","cross-cell heat-cell");
      paintHeatCell(b,crossValue(cell),scale,config.widgets.heat.color,config.widgets.heat.textColor);
      if(cell.provisional)b.classList.add("heat-preliminary");
      b.title=row.name+" · "+cross.columns[i]+" · "+heatLabel+": "+fmt(crossValue(cell))+" · "+(en?"Positive / known: ":"Положительные / известные: ")+cell.positive+"/"+cell.known;b.setAttribute("aria-label",b.title);b.disabled=!cell.count;
      b.onclick=()=>view==="computers"&&m.poll?showComputer(row.name,cross.columns[i],null,b):onFilter({[filterKey]:row.name,[crossKey]:cross.columns[i],from:f.from,to:f.to});td.append(b);tr.append(td)
    });cb.append(tr)}ct.append(cb);cs.append(ct);heat.append(caption);if(config.widgets.heat.showLegend)heat.append(heatLegend(lang,scale,config.widgets.heat.color,config.widgets.heat.textColor));heat.append(cs,el("small",heatLabel+" · "+(en?"Click to filter both dimensions. Do not interpret estimated starts as actual launches.":"Клик фильтрует оба измерения. Расчётные начала не являются фактическими запусками.")));
  }
  if(view==="computers"&&m.poll)heat.append(computerDetail);
  const quality=panel("quality",(m.poll?(en?"Received record quality":"Качество полученных записей"):t("quality"))),q=canvas(quality,t("quality"),"quality"),parts=[[m.quality.knownClosed,"#38b9ba",t("closed")],[m.quality.knownPrelim,"#eab35b",t("prelim")],[m.quality.unknown,"#657487",t("unknown")]];
  repaintCanvas(q,quality,"quality",()=>{let start=-Math.PI/2;const radius=Math.min(q.width/3,q.height/2-24,quality.classList.contains("chart-expanded")?240:74),cx=q.width/2,cy=q.height/2;
  for(const [v,color] of parts){const end=start+2*Math.PI*v/Math.max(1,m.rows);q.ctx.beginPath();q.ctx.arc(cx,cy,radius,start,end);if(config.widgets.quality.type==="donut")q.ctx.arc(cx,cy,radius*.64,end,start,true);else q.ctx.lineTo(cx,cy);q.ctx.closePath();q.ctx.fillStyle=color;q.ctx.fill();start=end}
  q.ctx.fillStyle=q.fg;q.ctx.textAlign="center";q.ctx.font="bold 18px system-ui";if(config.widgets.quality.type==="donut"&&config.widgets.quality.showValues)q.ctx.fillText(fmt(m.rows),cx,cy+5);q.ctx.textAlign="start";});
  expandedDetails(quality,[en?"Status":"Статус",t("count"),"%"],()=>parts.map(([v,,label])=>[label,v,m.rows?100*v/m.rows:0]));
  if(config.widgets.quality.showLegend)for(const [v,color,label] of parts){const legend=el("div",undefined,"quality-legend"),swatch=el("span",undefined,"quality-dot");swatch.style.background=color;legend.append(swatch,el("span",label));if(config.widgets.quality.showValues)legend.append(el("strong",fmt(v)));quality.append(legend)}
  const distributionValues=m.poll?m.usage.sessions.map(s=>s.minutes):m.values,distUnit=m.poll?(en?"min":"мин"):m.unit;
  const dist=panel("distribution",(m.poll?(en?"Estimated session duration":"Длительность расчётных сеансов"):t("distribution"))+" · "+distUnit),frequency=boundedFrequency(distributionValues),bins=frequency.bins,d=canvas(dist,t("distribution"),"distribution"),dmax=Math.max(1,...bins.map(b=>b.count));
  repaintCanvas(d,dist,"distribution",()=>{const bw=(d.width-50)/Math.max(1,bins.length);
  d.ctx.fillStyle=d.fg;d.ctx.strokeStyle=d.line;if(config.widgets.distribution.showGrid)for(let i=1;i<=4;i++){const yy=d.height-42-(d.height-65)*i/4;d.ctx.beginPath();d.ctx.moveTo(34,yy);d.ctx.lineTo(d.width-16,yy);d.ctx.stroke()}if(config.widgets.distribution.showAxes)d.ctx.fillText(config.widgets.distribution.yLabel||t("count"),1,13);bins.forEach(({min,max,count:n},i)=>{const xx=34+i*bw,hh=(d.height-65)*n/dmax;d.ctx.fillStyle=config.widgets.distribution.color;if(config.widgets.distribution.type==="dot"){d.ctx.beginPath();d.ctx.arc(xx+bw/2,d.height-42-hh,4,0,Math.PI*2);d.ctx.fill()}else d.ctx.fillRect(xx,d.height-42-hh,Math.max(2,bw-4),hh);d.ctx.fillStyle=d.fg;if(config.widgets.distribution.showAxes&&(i%Math.max(1,Math.ceil(bins.length/8))===0||i===bins.length-1))d.ctx.fillText(min===max?fmt(min):fmt(min)+"–"+fmt(max),xx,d.height-24);if(config.widgets.distribution.showValues)d.ctx.fillText(String(n),xx,Math.max(12,d.height-47-hh))});
  if(config.widgets.distribution.showAxes)d.ctx.fillText(config.widgets.distribution.xLabel||distUnit,34,d.height-4);});
  expandedDetails(dist,[en?"From":"От",en?"To":"До",t("count"),"%"],()=>bins.map(b=>[b.min,b.max,b.count,distributionValues.length?100*b.count/distributionValues.length:0]));
  if(frequency.grouped)dist.append(el("small",en?"Adjacent distinct values grouped; total frequency preserved":"Соседние различные значения объединены; сумма частот сохранена"));
  const stats=describeReportSamples(distributionValues);
  dist.append(el("small","N: "+stats.count+" · P25: "+fmt(stats.p25)+" · P50: "+fmt(stats.p50)+" · P75: "+fmt(stats.p75)+" · P95: "+fmt(stats.p95)+" · IQR: "+fmt(stats.iqr)+" "+distUnit+" · "+(en?"nearest rank":"ближайший ранг")));
  dist.append(el("small",(en?"Sample mean":"Среднее выборки")+": "+fmt(stats.mean)+" · "+(en?"Sample standard deviation":"Выборочное стандартное отклонение")+": "+fmt(stats.sampleStd)+" "+distUnit));

  dist.append(el("small",t("known")+" "+m.total.known+" · "+t("unknown")+" "+m.total.unknown+" · "+t("provisionalCount")+": "+m.total.provisional));
  if(view==="analytics"){
    const sourcePanel=panel("sourceQuality",t("sourceQuality")),tw=el("div",undefined,"table-wrap"),st=el("table"),sh=el("thead"),sr=el("tr");
    st.setAttribute("data-filter-scope","source-quality");for(const name of ["channel","unit","count","known","unknown","mean","provisionalCount"])sr.append(el("th",t(name)));sh.append(sr);st.append(sh);
    const sb=el("tbody");
    for(const channel of ["POLL","GUARD","SESS-COUNT","SESS-FLEX"]){
      const item=buildReport(data,{...f,channel},view),r=el("tr");
      for(const v of [channel,item.unit,fmt(item.rows),fmt(item.total.known),fmt(item.total.unknown),item.poll?"—":fmt(item.total.mean),fmt(item.total.provisional)])r.append(el("td",v));
      sb.append(r);
    }st.append(sb);tw.append(st);sourcePanel.append(tw);
  }
  const detail=panel("table",content.table),wrap=el("div",undefined,"table-wrap"),tt=el("table"),header=el("tr");tt.setAttribute("data-filter-scope","groups");
  const groupProfile=config.tables.groups;
  const groupDescriptors=[
    ["group",content.group,g=>g.name],
    ...content.columns.map(([label,fn],i)=>[m.poll&&i>=content.columns.length-3?["deviceHours","userHours","sessions"][i-(content.columns.length-3)]:view==="analytics"?["knownShare","positiveShare"][i]:view==="overview"?["users","computers"][i]:view==="programs"?["users","computers","days","positiveDays"][i]:["products",view==="users"?"computers":"users","days","positiveDays"][i],label,fn]),
    ...([[ "count","count"],["known","known"],["unknown","unknown"],["provisional","provisionalCount"],...(m.poll?[]:[["mean","mean"],["peak","peak"]])].map(([id,label])=>[id,t(label),g=>g[id]]))
  ];
  const groupShown=groupProfile.order.flatMap(id=>{const descriptor=groupDescriptors.find(d=>d[0]===id);return descriptor&&groupProfile.items[id].visible?[descriptor]:[]});
  const groupPinLeft=new Map();let groupPinOffset=0;for(const [id] of groupShown)if(groupProfile.items[id].pinned){groupPinLeft.set(id,groupPinOffset);groupPinOffset+=groupProfile.items[id].width}
  const setCell=(cell,id,value)=>{const cfg=groupProfile.items[id];cell.style.width=cfg.width+"px";cell.style.minWidth=cfg.width+"px";cell.style.maxWidth=cfg.width+"px";cell.style.overflowWrap="anywhere";if(cfg.pinned){cell.classList.add("report-column-pinned");cell.style.left=groupPinLeft.get(id)+"px"}const h=tableColumnHighlight(value,cfg);if(h)cell.dataset.highlight=h;return cell};
  for(const [id,label] of groupShown)header.append(setCell(el("th",label),id,label));
  const hd=el("thead");hd.append(header);tt.append(hd);const bd=el("tbody");
  const tableFilters={};
  function pagedRows(source,scope,body,parent,size,values,renderRow){
    let page=0,pageData=null,virtual=false,lastWindow="",filtered=null;
    const viewport=body.closest?.(".table-wrap"),bar=el("div",undefined,"report-toolbar paged-report"),prev=el("button",en?"Previous":"Назад"),next=el("button",en?"Next":"Далее"),status=el("span");
    status.setAttribute("role","status");bar.append(prev,next,status);parent.append(bar);
    const spacer=(height,cols)=>{const tr=el("tr",undefined,"report-virtual-spacer"),td=el("td");td.colSpan=cols;td.style.height=height+"px";tr.append(td);return tr};
    function paint(){
      if(!pageData)return;
      if(!virtual){body.replaceChildren(...pageData.rows.map(renderRow));return}
      const window=virtualReportWindow(pageData.rows.length,viewport?.scrollTop??0,34,viewport?.clientHeight||420);
      const key=window.start+":"+window.end;if(key===lastWindow)return;lastWindow=key;
      const nodes=[];if(window.top)nodes.push(spacer(window.top,body.parentElement?.tHead?.rows?.[0]?.cells?.length??1));
      for(const item of pageData.rows.slice(window.start,window.end)){const node=renderRow(item);node.classList.add("report-virtual-row");nodes.push(node)}
      if(window.bottom)nodes.push(spacer(window.bottom,body.parentElement?.tHead?.rows?.[0]?.cells?.length??1));
      body.replaceChildren(...nodes);
    }
    function draw(reset=false){
      if(reset){page=0;filtered=null}
      if(filtered===null)filtered=hasTableRecordFilter(view,scope)?source.filter(r=>tableRecordMatches(view,scope,values(r))):source;
      const expanded=parent.classList.contains("chart-expanded");
      const availableHeight=expanded?Math.max(0,window.innerHeight-Math.max(0,parent.getBoundingClientRect().top)-112):0;
      const visibleRows=expanded?Math.max(200,Math.min(1000,Math.floor(availableHeight/32))):size;
      const effectiveSize=expanded?Math.max(size,visibleRows):size;
      const pages=Math.max(1,Math.ceil(filtered.length/effectiveSize));page=Math.min(page,pages-1);
      pageData={rows:filtered.slice(page*effectiveSize,(page+1)*effectiveSize),total:filtered.length,index:page,pages,sourceTotal:source.length};
      virtual=Boolean(viewport&&pageData.rows.length>80);
      if(viewport){viewport.classList.toggle("report-virtual-viewport",virtual);viewport.scrollTop=0}
      lastWindow="";paint();prev.disabled=page===0;next.disabled=page>=pageData.pages-1;
      status.textContent=(en?"Page ":"Страница ")+(page+1)+"/"+pageData.pages+" · "+pageData.total+"/"+pageData.sourceTotal+" "+(en?"matching rows":"строк по фильтрам");
    }
    let paintFrame=0;viewport?.addEventListener?.("scroll",()=>{if(virtual&&!paintFrame)paintFrame=requestAnimationFrame(()=>{paintFrame=0;paint()})},{passive:true});
    if(viewport&&typeof ResizeObserver!=="undefined"){const resizeObserver=new ResizeObserver(()=>{if(virtual){lastWindow="";paint()}});resizeObserver.observe(viewport);parent.addEventListener("dashspec-dispose",()=>resizeObserver.disconnect(),{once:true})}
    parent.addEventListener("dashspec-fullscreen",()=>{page=0;draw()});
    prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};tableFilters[scope]=()=>draw(true);draw();
  }
  const groupValues=g=>groupShown.map(([,,getter])=>{const v=getter(g);return typeof v==="number"?fmt(v):v===null?"—":String(v)});
  tt.append(bd);wrap.append(tt);detail.append(wrap);
  if(config.widgets.table.visible)pagedRows(m.groups,"groups",bd,detail,config.widgets.table.pageSize,groupValues,g=>{const row=el("tr");if(dimensionValues(f[filterKey]).includes(g.name)){row.classList.add("linked-selection-active");row.setAttribute("aria-selected","true")}for(const [id,,getter] of groupShown){const value=getter(g),td=setCell(el("td"),id,value);if(id==="group"){const button=el("button",String(value));button.onclick=()=>onFilter({[filterKey]:g.name,from:f.from,to:f.to});td.append(button)}else td.textContent=tableColumnValue(value,groupProfile.items[id],lang);row.append(td)}return row});
  const gantt=panel("gantt",en?"Gantt · estimated POLL sessions":"Gantt · расчётные сеансы POLL");
  if(config.widgets.gantt.visible){if(m.poll)renderPollGantt(gantt,m.usage.sessions,m.days,lang,onFilter,config.widgets.gantt,sourceData?.products??[],true);else gantt.append(el("p",en?"Estimated Gantt requires five-minute POLL presence observations.":"Расчётный Gantt требует пятиминутных наблюдений присутствия POLL."));}
  if(view==="programs"&&config.widgets.table.visible&&m.poll&&m.usage.sessions.length){
    const sw=el("div",undefined,"table-wrap"),st=el("table"),sh=el("thead"),sr=el("tr"),sb=el("tbody");
    st.setAttribute("data-filter-scope","sessions");const sessionCols=config.tables.sessions,sessionIds=["product","user","device","start","end","minutes","status"],sessionLabels=en?["Software","User","Device","Estimated start UTC","End UTC","Minutes","Status"]:["ПО","Пользователь","Компьютер","Расчётное начало UTC","Окончание UTC","Минут","Статус"];
    const sessionShown=sessionCols.order.filter(id=>sessionCols.items[id].visible),sessionPinLeft=new Map();let sessionPinOffset=0;for(const id of sessionShown)if(sessionCols.items[id].pinned){sessionPinLeft.set(id,sessionPinOffset);sessionPinOffset+=sessionCols.items[id].width}
    const sessionCell=(tag,id,value)=>{const cell=el(tag),cfg=sessionCols.items[id];cell.style.width=cfg.width+"px";cell.style.minWidth=cfg.width+"px";cell.style.maxWidth=cfg.width+"px";if(cfg.pinned)cell.classList.add("report-column-pinned");const h=tableColumnHighlight(value,cfg);if(h)cell.dataset.highlight=h;cell.textContent=tag==="th"?sessionLabels[sessionIds.indexOf(id)]:tableColumnValue(value,cfg,lang);return cell};
    for(const id of sessionShown)sr.append(sessionCell("th",id));
    sh.append(sr);st.append(sh);
    const time=t=>t.slice(0,19).replace("T"," ");
    const sorted=[...m.usage.sessions].sort((a,b)=>b.end.localeCompare(a.end)||a.identity.localeCompare(b.identity));
    const sessionValues=session=>{const [product,user,device]=JSON.parse(session.identity);return [product,user,device,time(new Date(Date.parse(session.start)+1000).toISOString()),time(session.end),session.minutes,session.preliminary?(en?"Provisional estimate":"Предварительная оценка"):(en?"Estimate":"Оценка")]};
    st.append(sb);sw.append(st);detail.append(el("h3",en?"Estimated sessions":"Расчётные сеансы"),sw,el("small",en?"Within selected window; boundaries clipped by filters":"В выбранном периоде; границы ограничены фильтрами"));
    const sessionVisibleValues=session=>{const values=sessionValues(session);return sessionShown.map(id=>values[sessionIds.indexOf(id)])};
    if(config.widgets.table.visible)pagedRows(sorted,"sessions",sb,detail,config.widgets.table.sessionPageSize,sessionVisibleValues,session=>{const r=el("tr"),values=sessionValues(session);for(const id of sessionShown)r.append(sessionCell("td",id,values[sessionIds.indexOf(id)]));return r});

  }
  for(const [id,control] of resizeControls)panels.get(id).append(control);
  if(onChartFilter){installTableFilters(container,lang,view,tableFilters);installButtonTips(container,lang)}
}

// Shared timeline settings for software, users and computers.
function dayNavigation(entries,date,select){const index=entries.findIndex(x=>x.date===date);return {can:delta=>index>=0&&index+delta>=0&&index+delta<entries.length,move:delta=>{if(index>=0&&entries[index+delta])select(entries[index+delta])}}}
function selectHeatDate(host,date){for(const b of host.querySelectorAll("button[data-heat-date]"))b.setAttribute("aria-pressed",String(b.dataset.heatDate===date))}
function renderConcurrentTimeline(left,plot,points,show,en,dayNav=null,toolbarTarget=null){
 const L=(ru,eng)=>en?eng:ru,key="dashspec.concurrent.timeline.v1";
 let prefs={start:6,end:21,step:5,defaultType:"bar"};try{const x=JSON.parse(localStorage.getItem(key));if(x&&Number.isInteger(x.start)&&Number.isInteger(x.end)&&x.start>=0&&x.end<=24&&x.start<x.end&&[5,60].includes(x.step)&&["bar","line","area"].includes(x.defaultType))prefs={...prefs,...x}}catch{}
 const title=el("button",undefined,"chart-title-filter"),settings=el("button",L("Настройки шкалы","Timeline settings")),switchType=el("button",undefined,"concurrent-chart-type"),form=el("div",undefined,"concurrent-time-settings"),axis=el("div",undefined,"concurrent-user-axis");
 const start=el("select"),end=el("select"),step=el("select"),defaultType=el("select");
 for(let h=0;h<=24;h++){for(const select of [start,end]){const o=el("option",String(h).padStart(2,"0")+":00");o.value=String(h);select.append(o)}}
 for(const n of [5,60]){const o=el("option",n===5?L("5 мин","5 min"):L("1 час","1 hour"));o.value=String(n);step.append(o)}
 const typeNames={bar:L("Столбчатая","Bar"),line:L("Линейная","Line"),area:L("С областями","Area")};
 for(const type of ["bar","line","area"]){const o=el("option",typeNames[type]);o.value=type;defaultType.append(o)}
 for(const [label,control] of [[L("Начало UTC","Start UTC"),start],[L("Конец UTC","End UTC"),end],[L("Интервал","Interval"),step],[L("Тип диаграммы по умолчанию","Default chart type"),defaultType]]){const l=el("label",label);l.append(control);form.append(l)}
 start.value=String(prefs.start);end.value=String(prefs.end);step.value=String(prefs.step);defaultType.value=prefs.defaultType;form.hidden=true;const save=el("button",L("Применить","Apply"));form.append(save);
 const toggle=()=>{form.hidden=!form.hidden};title.onclick=toggle;settings.onclick=toggle;const toolbar=el("div",undefined,"timeline-toolbar"),heading=left.querySelector("h3");if(heading)toolbar.append(heading);toolbar.append(title,settings,switchType);settings.title=L("Настройка начального и конечного времени","Configure start and end time");left.prepend(toolbar);queueMicrotask(()=>{if(!left.isConnected)return;const host=toolbarTarget||left.closest(".panel"),fullscreen=host?.querySelector(".chart-fullscreen");if(fullscreen){fullscreen.parentNode.insertBefore(switchType,fullscreen);switchType.classList.add("beside-fullscreen")}});if(plot.parentNode!==left)left.append(plot);left.insertBefore(form,plot);left.append(axis);
 const value=p=>p.count===undefined?p.value:p.count;let selectedType=prefs.defaultType,validTypes=["bar"];
 function draw(){
 title.textContent=L("Динамика, ","Trend, ")+(prefs.step===5?L("5 мин","5 min"):L("1 час","1 hour"));plot.replaceChildren();axis.replaceChildren();const bins=[];
 for(let i=prefs.start*12;i<prefs.end*12;i+=prefs.step/5){const group=points.slice(i,i+prefs.step/5),known=group.filter(p=>value(p)!==null),p=known.reduce((best,x)=>!best||value(x)>value(best)?x:best,null)??group[0];if(p)bins.push(p)}
 validTypes=["bar"];if(bins.filter(p=>value(p)!==null).length>=2)validTypes.push("line","area");for(const option of defaultType.options)option.disabled=!validTypes.includes(option.value);if(!validTypes.includes(selectedType))selectedType="bar";
 switchType.textContent=selectedType==="bar"?"▥":selectedType==="line"?"⌁":"▱";switchType.title=L("Тип диаграммы: ","Chart type: ")+typeNames[selectedType]+" · "+L("нажмите для смены","click to change");switchType.setAttribute("aria-label",switchType.title);
 plot.style.width=axis.style.width=prefs.step===60?"33.333%":"100%";plot.style.minWidth=axis.style.minWidth=prefs.step===60?"240px":"0";plot.style.gridTemplateColumns="repeat("+Math.max(1,bins.length)+",minmax(2px,1fr))";plot.classList.toggle("timeline-line",selectedType==="line");plot.classList.toggle("timeline-area",selectedType==="area");const max=bins.reduce((a,p)=>Math.max(a,value(p)??0),1);let best=null;
 if(selectedType!=="bar"&&bins.length){const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 1000 100");svg.setAttribute("preserveAspectRatio","none");svg.classList.add("concurrent-chart-overlay");let run=[];function flush(){if(!run.length)return;const line=document.createElementNS(ns,"polyline");line.setAttribute("points",run.map(p=>p.join(",")).join(" "));line.setAttribute("class","timeline-line-stroke");if(selectedType==="area"){const polygon=document.createElementNS(ns,"polygon");polygon.setAttribute("points",[[run[0][0],100],...run,[run.at(-1)[0],100]].map(p=>p.join(",")).join(" "));polygon.setAttribute("class","timeline-area-fill");svg.append(polygon)}svg.append(line);for(const p of run){const dot=document.createElementNS(ns,"circle");dot.setAttribute("cx",p[0]);dot.setAttribute("cy",p[1]);dot.setAttribute("r","1.5");dot.setAttribute("fill","#39b7bd");svg.append(dot)}run=[]}bins.forEach((p,i)=>{if(value(p)===null)flush();else run.push([(i+.5)*1000/bins.length,100-value(p)/max*90])});flush();plot.append(svg)}
 for(const p of bins){const b=el("button",undefined,"concurrent-user-bar");b.style.setProperty("--bar-height",((value(p)??0)/max*100)+"%");b.title=p.time.slice(11,16)+" UTC · "+(value(p)??"—");b.setAttribute("aria-label",b.title);if(value(p)===null)b.classList.add("unknown");if(selectedType!=="bar")b.classList.add("timeline-point-hit");b.onclick=()=>{for(const old of plot.querySelectorAll("[aria-pressed=true]"))old.setAttribute("aria-pressed","false");b.setAttribute("aria-pressed","true");show(p)};plot.append(b);if(!best||(value(p)??-1)>best.value)best={b,value:value(p)??-1}}
 if(dayNav){for(const [delta,caption] of [[-1,L("Предыдущий день","Previous day")],[1,L("Следующий день","Next day")]]){const b=el("button",delta<0?"‹":"›","program-day-overlay program-day-overlay-"+(delta<0?"prev":"next"));b.type="button";b.title=caption;b.setAttribute("aria-label",caption);b.disabled=!dayNav.can(delta);b.onclick=()=>dayNav.move(delta);plot.append(b)}}
 for(let h=prefs.start;h<=prefs.end;h++)axis.append(el("span",String(h).padStart(2,"0")+":00"));if(best&&best.value>=0){const label=el("span",String(best.value),"timeline-peak-label");best.b.append(label);best.b.classList.add("timeline-peak");best.b.click()}
 }
 switchType.onclick=()=>{form.hidden=false;defaultType.focus()};defaultType.onchange=()=>{if(validTypes.includes(defaultType.value)){selectedType=defaultType.value;draw()}};
 save.onclick=()=>{if(+start.value>=+end.value){end.setCustomValidity(L("Конец должен быть позже начала","End must follow start"));end.reportValidity();return}end.setCustomValidity("");prefs={start:+start.value,end:+end.value,step:+step.value,defaultType:defaultType.value};selectedType=prefs.defaultType;try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}form.hidden=true;draw()};draw();
}
