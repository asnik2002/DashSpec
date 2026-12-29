import {createActivityStatus} from "./activity-status.mjs";
import {buildComparison} from "./compare-report.mjs";
import {buildHelpIndex} from "./help-index.mjs";
import {databaseHelp} from "./help-database.mjs";
import {renderPilotMapping} from "./pilot-mapping.mjs";
import {auditAction,auditStatus} from "./audit-client.mjs";
import {attachDimensionPicker} from "./dimension-picker.mjs";
import {dimensionValues,compactDimension,selectDimension,selectedDimension,scopeAvailable,decodeFilterPresets,normalizeFilterPreset} from "./dimension-filters.mjs";
import {mountNativeReport,cancelNativeReport} from "./enterprise-native.mjs";
import {licenseExercise,kpiFormulaNotes} from "./help-advanced.mjs";
import {sqlPreviewResults} from "./help-sql-preview.mjs";
import {sqlHelp,sqlHelpPages,sqlExamples,sqlHelpGroup,sqlHelpGroups,isSqlHelpExample} from "./help-sql.mjs";
import {tableTopics,tableHelpPages,quiz,scoreQuiz} from "./help-training.mjs";
import {chartPassport,chartPassportSections} from "./chart-passports.mjs";
import {helpLessons,contextHelpIndex} from "./help-lessons.mjs";
import {kpiHelp} from "./help-kpi.mjs";
import {detailedHelp} from "./help-content.mjs";
import {createAnalyticsPool} from "./analytics-pool.mjs";
import {readComputerFilters,saveComputerFilters,defaultComputerFilters,computerGroupValue} from "./computer-filters.mjs";
import {mountQueryConsole} from "./query-console.mjs";
import {mountPerformanceMonitor} from "./performance-monitor.mjs";
import {readDevicePatterns,saveDevicePatterns,defaultDevicePatterns} from "./source-data.mjs";
import {recentDaysRange,calendarMonthRange} from "./overview-model.mjs";
import {analyticsHelpDomain,analyticsHelpTopics} from "./help-groups.mjs";
import {catalogThumbnail} from "./catalog-thumbnail.mjs";
import {readTemplates,saveTemplate,loadTemplate,removeTemplate} from "./report-templates.mjs";
import {catalogStyle,readCatalogStyle,saveCatalogStyle,resetCatalogStyle} from "./catalog-style.mjs";
import {applyFormLayout} from "./section-layout.mjs";
import {prepareSpecial,drawSpecial,technicalFixture} from "./special-charts.mjs";
import {chooseCatalogScope} from "./catalog-preview.mjs";
import {extraTypes,prepareExtra,drawExtra} from "./extra-charts.mjs";
import {addFullscreenButton,chartFullscreenActive} from "./chart-fullscreen.mjs";
import {renderAgentProposal} from "./agent-ui.mjs";
import {createSourceFixtureAsync} from "./source-data.mjs";
import {renderSourceData,renderUtilities,renderExecutive,resetSourceControls,renderSourcePreferences,renderUtilityLayoutSettings,cancelUtilityWork} from "./source-ui.mjs";
import {normalizeDateRange,installButtonTips,installTableFilters,tableRecordMatches,tableRecordFilters,resetColumnFilters} from "./ui-controls.mjs";
import {voicePanel} from "./voice-ui.mjs";
import {multiTypes,prepareMulti,drawMulti} from "./multi-charts.mjs";
import {defaultReportConfig,updateReportPage,initialReportHistory,decodeReportHistory,encodeReportHistory,reportPublished,previewReportRevision,publishReportHistory,exportReportProfile,importReportProfile,reportProfileMax,initialReportDraftHistory,changeReportDraftHistory,undoReportDraft,redoReportDraft} from "./report-settings.mjs";
import {createReportFixtureAsync} from "./report-model.mjs";
import {renderReport,resetReportZoom,reportConfigPanel} from "./report-ui.mjs";
import {advancedTypes,prepareAdvanced,drawAdvanced,layoutBeeswarm} from "./advanced-charts.mjs";
import {channels,defaultSettings,parseFixtures,indexFixtureData,indexFixtureDataAsync,filterRows,summary,paginate,validateSettings,publish,rollback,decodeHistory,exportFixtureCsv,histogram,ecdf,boxSummary,exportConfig,importConfig,assertCompatibleChartRows,decodeBookmarks,encodeBookmarks,saveBookmark,restoreBookmark,narrowFilters,drillObservation} from "./model.mjs";
const $=id=>document.getElementById(id);
const ru={designerGuideTitle:"Как пользоваться конструктором",designerGuide:"Выберите период, ПО и канал; затем тип диаграммы, цвет, оси и оформление. Нажмите Предпросмотр для проверки, Сохранить для записи версии. Возвращайтесь к сохранённому виду в конструкторе, используйте закладки для областей данных или экспортируйте настройки для последующего импорта. Для штатных отчётов настройте соответствующий виджет отдельно.",reportsLabel:"Отчёты",toolsLabel:"Инструменты",programs:"По программам",users:"По пользователям",computers:"По компьютерам",analytics:"Аналитика",editor:"Конструктор диаграмм",reportSubtitle:"",editorSubtitle:"Контрольный набор: 72 наблюдения для проверки отдельных типов",shown:"Показано",residual:"Остаток",retrospectiveFit:"Линейная аппроксимация наблюдений (не прогноз)",zoomFrom:"Масштаб: с",zoomTo:"по",zoomApply:"Приблизить период",drillBack:"←",drill:"Детализация дня",chartHeight:"Высота графика, px",annotation:"Комментарий (не данные)",mean:"Среднее известных",bookmarks:"Закладки (демо)",bookmarkName:"Имя закладки",saveBookmark:"Добавить",loadBookmark:"Открыть",deleteBookmark:"Удалить",densityBandwidth:"Ширина ядра (пусто: авто)",cusumTarget:"Цель CUSUM (обяз.)",normalQuantile:"Квантили N(0,1)",modeledDensity:"Модельная плотность",bandwidth:"Ширина ядра",retrospectiveIMR:"Ретроспективная I-карта (оценка MR; без тревог)",cumulativeDeviation:"Накопленное отклонение",frequencyArea:"Частота: площадь",frequencyRadius:"Частота: радиус",frequencyArc:"Частота: длина дуги",stemKey:"стебель × 10 + лист",absentDays:"Дни без наблюдения",exportConfig:"Экспорт настроек",importConfig:"Импорт настроек",sampleFrequency:"Частота наблюдаемых значений (не сумма метрик)",endpoints:"Первое и последнее наблюдения",fraction:"Доля наблюдений",quartiles:"Квартили",whiskers:"Усы",outliers:"Выбросы",bins:"Интервалы гистограммы",frequency:"Частота",helpTitle:"Справка",overview:"Обзор",compare:"Сравнение источников",catalog:"Каталог диаграмм",offline:"Автономный режим",fixture:"Только синтетические данные",notConnected:"SQL Server и источники не подключены",language:"Язык",theme:"Тема",from:"С даты",to:"По дату",product:"ПО",channel:"Канал",user:"Пользователь",device:"Компьютер",reset:"Сброс",observations:"Наблюдения",known:"Известные значения",peak:"Максимум наблюдений",provisional:"Предварительные",chart:"Динамика наблюдений",settings:"Настройки",type:"Тип диаграммы",color:"Цвет",font:"Шрифт, px",legend:"Легенда",preview:"Предпросмотр",save:"Сохранить",rollback:"Откат",records:"Наблюдения",sort:"Сортировка",date:"Дата",value:"Значение",pageSize:"Строк",unit:"Единица",status:"Статус",details:"Детали",reference:"Другой канал",comparisonNote:"Источники не суммируются. Разность только для совместимых метрик, единиц, периода и области.",search:"Поиск",requires:"Поля",acceptance:"Приёмка",footer:"NON-RELEASE · Локальный кандидат · G0–G5 BLOCKED",all:"Все",unknown:"Неизвестно",closed:"Закрытые",incomplete:"Неполные",corrected:"Уточнённые",awaiting_close:"Ожидает закрытия",available:"Рендерер fixture",unsupported:"Не реализовано",empty:"Нет наблюдений",incompatible:"Несопоставимо",compatible:"Сопоставимо",chooseProduct:"Для ряда выберите один продукт; матрица поддерживает несколько продуктов.",title:"Обзор использования ПО",subtitle:"Запись опроса демонстрационных наблюдений",snapshot:"день примера",saved:"Версия",draft:"Предпросмотр",error:"Настройки не применены",dayStatus:"Статус дня",observed:"наблюдений",legendLabel:"Наблюдаемые значения",export:"CSV (демо)",left:"Основной канал",right:"Другой канал"};
const en={designerGuideTitle:"How to use the designer",designerGuide:"Choose period, software and channel, then chart type and appearance. Preview before saving a revision. Reopen the saved designer view, bookmark data scopes or export settings for later import. Configure standard report widgets separately.",reportsLabel:"Reports",toolsLabel:"Tools",programs:"By software",users:"By user",computers:"By computer",analytics:"Analytics",editor:"Chart designer",reportSubtitle:"",editorSubtitle:"Reference dataset: 72 observations for individual chart tests",shown:"Shown",residual:"Residual",retrospectiveFit:"Retrospective linear fit (not a forecast)",zoomFrom:"Zoom from",zoomTo:"to",zoomApply:"Apply date zoom",drillBack:"←",drill:"Drill to day",chartHeight:"Chart height, px",annotation:"Comment (not data)",mean:"Mean of known values",bookmarks:"Bookmarks (fixture)",bookmarkName:"Bookmark name",saveBookmark:"Add",loadBookmark:"Open",deleteBookmark:"Delete",densityBandwidth:"Kernel bandwidth (blank: auto)",cusumTarget:"CUSUM target (required)",normalQuantile:"N(0,1) quantiles",modeledDensity:"Modeled density",bandwidth:"Bandwidth",retrospectiveIMR:"Retrospective I chart (MR estimate; no alarms)",cumulativeDeviation:"Cumulative deviation",frequencyArea:"Frequency: area",frequencyRadius:"Frequency: radius",frequencyArc:"Frequency: arc length",stemKey:"stem × 10 + leaf",absentDays:"Days without observations",exportConfig:"Export settings",importConfig:"Import settings",sampleFrequency:"Sample value frequency (not metric sum)",endpoints:"First and last observations",fraction:"Sample fraction",quartiles:"Quartiles",whiskers:"Whiskers",outliers:"Outliers",bins:"Histogram bins",frequency:"Frequency",helpTitle:"Help",overview:"Overview",compare:"Source comparison",catalog:"Chart catalog",offline:"Offline mode",fixture:"Synthetic data only",notConnected:"SQL Server and sources not connected",language:"Language",theme:"Theme",from:"From",to:"To",product:"Software",channel:"Channel",user:"User",device:"Computer",reset:"Reset",observations:"Observations",known:"Known values",peak:"Maximum observation",provisional:"Provisional",chart:"Observation trend",settings:"Settings",type:"Chart type",color:"Color",font:"Font, px",legend:"Legend",preview:"Preview",save:"Save",rollback:"Rollback",records:"Observations",sort:"Sort",date:"Date",value:"Value",pageSize:"Rows",unit:"Unit",status:"Status",details:"Details",reference:"Other channel",comparisonNote:"Sources are not added. Difference requires compatible metric, unit, period and scope.",search:"Search",requires:"Fields",acceptance:"Acceptance",footer:"NON-RELEASE · Local candidate · G0–G5 BLOCKED",all:"All",unknown:"Unknown",closed:"Closed",incomplete:"Incomplete",corrected:"Corrected",awaiting_close:"Awaiting closure",available:"Fixture renderer",unsupported:"Not implemented",empty:"No observations",incompatible:"Incompatible",compatible:"Comparable",chooseProduct:"Select one product for a series; matrix supports multiple products.",title:"Software usage overview",subtitle:"Demonstration observation snapshot",snapshot:"sample day",saved:"Version",draft:"Preview",error:"Settings not applied",dayStatus:"Day status",observed:"observations",legendLabel:"Observed values",export:"CSV (fixture)",left:"Primary channel",right:"Other channel"};
Object.assign(ru,{signedChange:"Разность соседних записей опроса",colorByValue:"Цвет по значению, полый контур — предварительность",hexCount:"Количество известных записей опроса в шестиугольной ячейке; контур — есть предварительные"});
Object.assign(en,{signedChange:"Adjacent observation difference",colorByValue:"Color by value, open outline = provisional",hexCount:"Known observation count in hexagonal bin; outline = includes provisional"});
Object.assign(ru,{helpShort:"Справка",voice:"Голосовой ввод",close:"Закрыть",settingsSection:"Раздел настроек",general:"Общие настройки",filtersTitle:"Фильтры и период"});
Object.assign(en,{helpShort:"Help",voice:"Voice input",close:"Close",settingsSection:"Settings section",general:"General settings",filtersTitle:"Filters and date range"});
Object.assign(ru,{connections:"Подключения к БД",dbMode:"Источник отчётов",dbDemo:"Демо",dbTest:"SQL Server (тест)",dbModeNote:"Тестовый режим действует только для отчётов по программам, пользователям и компьютерам. Остальные страницы — демо. При перезапуске — демо; карта сохраняется отдельным локальным JSON.",dbWizard:"Мастер подключения SQL Server",dbLab:"Локальная SQL-лаборатория",dbCheck:"Проверить API",dbProductionOff:"Промышленная БД не подключена",dbTestMode:"Режим SQL Server (тест)",dbSavedProfile:"Сохранённый профиль",dbProfileUnchecked:"Не проверен. Нажмите «Проверить API».",dbProfileInstruction:"Оператор сохраняет карту командой profile-save установщика. Реквизиты доступа не сохраняются; проверка профиля не является подключением к SQL."});
Object.assign(en,{connections:"Database connections",dbMode:"Report source",dbDemo:"Demo",dbTest:"SQL Server (test)",dbModeNote:"Test mode applies only to software, user and computer reports. Other pages use demo data. Restart defaults to demo; save the mapping as a separate local JSON.",dbWizard:"SQL Server connection wizard",dbLab:"Local SQL lab",dbCheck:"Check API",dbProductionOff:"Production database not connected",dbTestMode:"SQL Server test mode",dbSavedProfile:"Saved profile",dbProfileUnchecked:"Not checked. Click Check API.",dbProfileInstruction:"The operator saves the mapping using the installer profile-save command. Credentials are not stored; checking the profile does not connect to SQL."});
Object.assign(ru,{sources:"Исходные данные",utilities:"По утилитам",analytics:"Аналитика ПО",utilityAnalytics:"Аналитика утилит",utilitySources:"Исходные данные утилит",agent:"Параметры агента"});
Object.assign(en,{sources:"Source data",utilities:"By utility",analytics:"Software analytics",utilityAnalytics:"Utility analytics",utilitySources:"Utility source data",agent:"Agent parameters"});
let sourceData;
ru.bulletTarget="Цель доли положительных, % (демо)";en.bulletTarget="Positive share target, % (fixture)";
let lang="ru",view="overview",catalog,data,editorData,reportData,history,settings,page=0,previewing=false,bookmarks=[],drillStack=[];
const reportViews=new Set(["overview","programs","users","computers","analytics"]);
let reportFilters=null,editorFilters=null,overviewFilters=null,overviewOptions=[[],[],[]];
let reportConfig=defaultReportConfig(),reportConfigWarning=false,reportHistory=initialReportHistory(),reportStoredRaw=null,reportDraft=false;
const reportConfigKey="dashspec.fixture.report-layout.v1";
let draftUndo=null;
function setReportDraft(config,reset=false){
  draftUndo=reset?initialReportDraftHistory(config):changeReportDraftHistory(draftUndo??initialReportDraftHistory(reportConfig),config);
  reportConfig=draftUndo.present;reportDraft=JSON.stringify(config)!==JSON.stringify(reportPublished(reportHistory).config);render();
}
function navigateDraftHistory(direction){
  if(!draftUndo)return;const next=direction==="undo"?undoReportDraft(draftUndo):redoReportDraft(draftUndo);if(next===draftUndo)return;draftUndo=next;reportConfig=next.present;reportDraft=JSON.stringify(reportConfig)!==JSON.stringify(reportPublished(reportHistory).config);render();
}
document.addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.isComposing||event.repeat||!event.ctrlKey||event.altKey||event.metaKey||!reportViews.has(view)||!draftUndo)return;
  if(event.target instanceof Element&&event.target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false])"))return;
  if(document.querySelector("dialog[open]")&&!$("settingsDialog").open)return;
  const key=event.key.toLowerCase(),direction=key==="z"?(event.shiftKey?"redo":"undo"):key==="y"&&!event.shiftKey?"redo":null;
  if(!direction||!(direction==="undo"?draftUndo.past.length:draftUndo.future.length))return;
  event.preventDefault();navigateDraftHistory(direction);
});
function saveReportPage(next){
  try{setReportDraft(updateReportPage(reportConfig,view,next))}catch(e){error(e)}
}
function reportSession(){
  return {
    undoDepth:draftUndo?.past.length??0,redoDepth:draftUndo?.future.length??0,canUndo:!!draftUndo?.past.length,canRedo:!!draftUndo?.future.length,undo:()=>navigateDraftHistory("undo"),redo:()=>navigateDraftHistory("redo"),version:reportPublished(reportHistory).version,draft:reportDraft,versions:reportHistory.revisions.map(r=>r.version),
    templates:()=>readTemplates().items.map(t=>t.name),saveTemplate:name=>saveTemplate(name,reportConfig),loadTemplate:name=>setReportDraft(loadTemplate(name)),removeTemplate:name=>removeTemplate(name),
    publish:()=>{try{
      // Optimistic stale-tab detection; localStorage is not a transactional CAS.
      if(localStorage.getItem(reportConfigKey)!==reportStoredRaw)throw Error("Report layout changed in another tab; reload before publishing");
      const next=publishReportHistory(reportHistory,reportConfig,reportPublished(reportHistory).version),raw=encodeReportHistory(next);
      localStorage.setItem(reportConfigKey,raw);
      reportStoredRaw=raw;reportHistory=next;reportConfigWarning=false;setReportDraft(reportPublished(next).config,true);
    }catch(e){error(e)}},
    discard:()=>{try{setReportDraft(reportPublished(reportHistory).config,true)}catch(e){error(e)}},
    restore:version=>{try{setReportDraft(previewReportRevision(reportHistory,version))}catch(e){error(e)}},
    export:()=>{try{
      if(reportDraft)throw Error("Publish or discard report draft before export");
      const url=URL.createObjectURL(new Blob([exportReportProfile(reportHistory)],{type:"application/json"})),link=el("a");
      link.href=url;link.download="DashSpec_fixture_report_profile.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){error(e)}},
    import:async file=>{try{
      if(!file||file.size>reportProfileMax*4)throw Error("Invalid report profile size");
      const expected=reportConfig;
      const next=importReportProfile(await file.text());
      if(reportConfig!==expected)throw Error("Report draft changed while reading the file");
      setReportDraft(next);
    }catch(e){error(e)}}
  };
}
const tr=k=>(lang==="en"?en:ru)[k]??k;
const fmt=v=>v===null||v===undefined?"—":String(v);
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function cell(row,text,cls){row.append(el("td",text,cls))}
function replaceChildren(id,nodes){$(id).replaceChildren(...nodes)}
function error(e){const target=$("settingsDialog").open?$("settingsError"):$("error");target.textContent=tr("error")+": "+e.message;target.hidden=false}
function clearError(){$("error").hidden=true;$("settingsError").hidden=true}
const dimensionIds=["product","user","device"],dimensionPickers=new Map();
function filters(){const prefs=dimensionVisibility();return {channel:$("channel").value,...Object.fromEntries(dimensionIds.map(id=>[id,prefs[id]===false?"":selectedDimension($(id))])),from:$("from").value,to:$("to").value}}
function visibilityStorage(){try{const value=JSON.parse(localStorage.getItem("dashspec.dimensionVisibility")||"{}");return value&&typeof value==="object"&&!Array.isArray(value)?value:{}}catch{return {}}}
function dimensionVisibility(){const prefs=visibilityStorage();return {...prefs,...(prefs.pages?.[view]??{})}}
function filterPresetControls(host){
 const L=(ru,en)=>lang==="ru"?ru:en,key="dashspec.filter-presets.v1",box=el("section",undefined,"panel"),name=el("input"),list=el("select"),save=el("button",L("Сохранить набор","Save preset")),load=el("button",L("Применить набор","Load preset")),remove=el("button",L("Удалить","Delete"));
 name.placeholder=L("Название набора","Preset name");name.maxLength=60;name.setAttribute("aria-label",name.placeholder);list.setAttribute("aria-label",L("Сохранённые наборы","Saved presets"));
 const read=()=>decodeFilterPresets(localStorage.getItem(key)),write=items=>{const raw=JSON.stringify(items);decodeFilterPresets(raw);localStorage.setItem(key,raw)};
 const refresh=()=>{try{list.replaceChildren(...read().map(item=>new Option(item.name,item.name)))}catch(e){error(e)}};
 save.onclick=()=>{try{const n=name.value.trim();write([...read().filter(x=>x.name!==n),{name:n,scope:normalizeFilterPreset(filters())}]);refresh();list.value=n;name.value=""}catch(e){error(e)}};
 load.onclick=()=>{try{const preset=read().find(x=>x.name===list.value);if(!preset)throw Error("Preset unavailable");if(dimensionIds.some(id=>dimensionVisibility()[id]===false&&dimensionValues(preset.scope[id]).length))throw Error(L("Включите скрытые фильтры перед загрузкой набора","Enable hidden filters before loading preset"));applyFilters(preset.scope);drillStack=[];resetReportZoom();render()}catch(e){error(e)}};
 remove.onclick=()=>{try{write(read().filter(x=>x.name!==list.value));refresh()}catch(e){error(e)}};
 box.append(el("h3",L("Наборы фильтров","Filter presets")),name,save,list,load,remove);host.append(box);refresh()
}
function applyDimensionVisibility(){const prefs=dimensionVisibility();for(const id of dimensionIds){const select=$(id),label=select.closest(".dimension-control");if(label)label.hidden=prefs[id]===false;if(prefs[id]===false){selectDimension(select,"");const picker=dimensionPickers.get(id);if(picker)picker.box.open=false}}}
function refreshDimensionPickers(){for(const picker of dimensionPickers.values())picker.refresh(lang)}
function installFilterSearch(){for(const id of dimensionIds){if(!dimensionPickers.has(id))dimensionPickers.set(id,attachDimensionPicker($(id),tr(id),lang,()=>$(id).dispatchEvent(new Event("change"))))}refreshDimensionPickers()}
function selectOptions(id,values,all=true){const select=$(id),selected=selectedDimension(select);replaceChildren(id,[...(all?[new Option(tr("all"),"")]:[]),...(id==="device"?readComputerFilters().map(v=>new Option(v,computerGroupValue(v))):[]),...values.map(v=>new Option(v,v))]);const available=new Set([...select.options].map(o=>o.value));selectDimension(select,compactDimension(dimensionValues(selected).filter(v=>available.has(v))));dimensionPickers.get(id)?.refresh(lang,true)}
function defaultPeriodDays(){try{return localStorage.getItem("dashspec.defaultPeriodDays")==="7"?7:30}catch{return 30}}
const filterMetadata=new WeakMap();
function fillFilters(){
 let meta=filterMetadata.get(data);
 if(!meta){
  const sets=[new Set(),new Set(),new Set()];let first=null,end=null;
  for(const r of data.metrics){const d=r.period.from.slice(0,10);if(first===null||d<first)first=d;if(end===null||d>end)end=d;sets[0].add(r.dimensions.product_id);sets[1].add(r.dimensions.user_id);sets[2].add(r.dimensions.device_id)}
  meta={first,end,values:sets.map(x=>[...x].sort())};filterMetadata.set(data,meta);
 }
 const start=new Date(meta.end+"T00:00:00Z");start.setUTCDate(start.getUTCDate()-defaultPeriodDays()+1);
 $("from").value=data===editorData?meta.first:[meta.first,start.toISOString().slice(0,10)].sort().at(-1);$("to").value=meta.end;
 for(const [i,id] of dimensionIds.entries())selectOptions(id,meta.values[i]);
 $("product").selectedIndex=data===editorData?1:0;$("channel").value="POLL";$("user").value="";$("device").value="";
}

const helpPages={
 ru:[
 ["Множественные фильтры","Раскройте ПО, Пользователь или Компьютер. Выберите флажки, используйте поиск * ? [A-Z] и альтернативы ; или |, выберите найденные и нажмите Применить. Очистить означает все значения. ИЛИ внутри фильтра, И между фильтрами. Скрытый фильтр сбрасывается. В настройках можно сохранить набор и видимость отдельно по страницам. Исключить отмеченные означает оставить все остальные; исключение всех запрещено, поскольку пустой выбор означает «Все»."],
 ["Консоль SQL","На главном экране под виджетами: запросы SELECT по всей демонстрационной истории, подсказки команд и полей, Ctrl+Enter, отмена, копирование и XLSX. JOIN, подзапросы и подключение SQL Server пока не поддерживаются."],
 ["Прогноз потребности в лицензиях","В настройке «Столбцы и порядок» можно скрывать и возвращать показатели, менять порядок стрелками; настройки сохраняются локально. Уникальные пользователи считаются по исходным событиям ПО за выбранное окно, а не по дневным пикам. По программам: последние 365 дней POLL независимо от фильтров. Max — зрелый наблюдаемый пик, загрузка — Max / закуплено, дни 100% — число наблюдаемых дней достижения ёмкости, тренд — отношение средних пиков полугодий в процентах. Резерв +5% при достижении заданного числа дней. 0* означает неизвестное, а не ноль. Последнее использование и активные дни основаны на положительных зрелых наблюдениях. POLL не доказывает выдачу лицензии; сверяйте с лицензионным сервером. Копирование и XLSX доступны."],
 ["Компьютеры и Gantt","Настройки → Фильтры: подстроки CAD, SPI, SPPID или собственные, без учёта регистра. Категории аналитики настраиваются отдельно. Gantt: Назад/Далее меняют день, Пред./След. стр. меняют страницу связок."],
 ["Фильтры","Обзор показывает историю каталога и наблюдения выбранного периода раздельно; канал POLL и вызовы утилит не суммируются. Часы компьютеров в обзоре объединяют параллельное ПО, а часы ПО×ПК в отчёте суммируют его. Выберите период, продукт и канал. POLL — наблюдения процессов; GUARD и SESS-COUNT — наблюдения сеансов в синтетическом примере; SESS-FLEX — единицы лицензий. Не суммируйте эти показатели."],
 ["Сравнение","Откройте сравнение источников и выберите второй канал. Δ вычисляется только для совпадающих метрики, единицы, области, версии и периода. Нулевая величина не равна неизвестной."],
 ["Конструктор","Выберите поддерживаемый тип, цвет, шрифт, оси. Предпросмотр не сохраняет версию. Сохранение создаёт версию; откат добавляет новую версию предыдущего вида. Каталог показывает 119 позиций, неподдерживаемые не имитируются."],
 ["Экспорт","После сохранения настроек CSV содержит синтетические строки фильтра, provenance, статус дня и версии. Сегодня в примере предварительно. Экспорт в production и серверная авторизация не реализованы."],
 ["Ограничения","Демо не подключается к корпоративной БД и не работает с реальными лицензиями. Вся информация — синтетическая. Роли и права в production, браузерный приёмочный тест и интеграция NOT RUN."] ],
 en:[
 ["Multiple filters","Open Software, User or Computer. Select checkboxes, use * ? [A-Z] and alternatives ; or |, select matches and press Apply. Clear means all values. OR within a dimension, AND across dimensions. Hidden filters are reset. Settings support saved presets and page-specific visibility. Exclude checked keeps all other values; excluding everything is rejected because an empty selection means All."],
 ["SQL console","Below overview widgets: read-only SELECT over all fixture history, suggestions, Ctrl+Enter, cancellation, copy and XLSX. JOIN, subqueries and SQL Server connection are not supported yet."],
 ["License demand forecast","Use Columns and order to show/hide metrics and reorder them; preferences are saved locally. Unique users are counted from source software events, not daily peaks. Last 365 days of POLL regardless of filters. Peak utilization = annual peak / purchased; saturation days count observed days reaching capacity; trend is the ratio of half-year mean peaks. Reserve +5% at the configured threshold. 0* means unknown. Last use and active days use mature positive observations. POLL is not proof of license checkout."],
 ["Computer filters and Gantt","Settings → Filters: CAD, SPI, SPPID or custom case-insensitive substrings. Analytics categories are separate. Gantt Previous/Next changes day; page buttons change identity page."],
 ["Filters","Overview separates historical totals from selected observations; POLL and utility calls are not added. Computer hours on Overview remove overlapping software, while software-device hours in reports add it. Select period, product and channel. POLL is observed processes; GUARD and SESS-COUNT are synthetic session observations; SESS-FLEX is license units. Do not sum these metrics."],
 ["Compare","Open source comparison and select another channel. Delta requires matching metric, unit, scope, version and period. Zero is not unknown."],
 ["Designer","Choose a supported type, color, font and axes. Preview does not save a version. Save creates a version; rollback appends a previous configuration. All 119 positions appear; unsupported types are not emulated."],
 ["Export","After saving settings, CSV contains filtered synthetic rows, provenance, day status and versions. Today's fixture is provisional. Production export and server authorization are not implemented."],
 ["Limits","The demo does not connect to corporate databases or change licenses. All data are synthetic. Production roles/permissions, browser acceptance and integration are NOT RUN."] ]};
const extraHelp={
ru:[
["Навигация и верхняя панель","Обзор — общий портфель. По программам — пользователей и ПК по каждому ПО; по пользователям — ПО и ПК каждого пользователя; по компьютерам — ПО и пользователей каждого ПК; аналитика — полнота, P50/P95, раздельные каналы. Шестерёнка — общий центр настроек; вопрос — эта справка, поиск по разделам; микрофон — команды и проверка устройства. Язык RU/EN меняет интерфейс; тема Dark/Light/Contrast меняет оформление."],
["Сценарий: найти ПО и его пользователей","Выберите По программам, период, POLL и нужное ПО. Нажмите строку рейтинга или ячейку тепловой карты для сужения фильтра; Назад по фильтрам возвращает предыдущее состояние. Сброс восстанавливает исходные условия. Колесо над трендом масштабирует окно, протягивание выделяет период, +/− и Escape или кнопки масштаба работают с клавиатуры."],
["Сценарий: настроить отчёт","Шестерёнка открывает настройки текущей страницы; другие разделы — в левой панели. Ctrl + перетаскивание перемещает виджет в сетке, без отдельного режима. Заголовок диаграммы — название, фильтры расположены в верхней панели; заголовок столбца — фильтр таблицы. Вид, цвет применимых серий, шрифт, высота, подписи, комментарий, видимость и ширина настраиваются для каждого виджета; тренд поддерживает выбор показателя. Выше/Ниже или перетаскивание меняют порядок. В отчёте режим настройки расположения позволяет двигать и менять размер карточек. Сброс возвращает стандарт конкретной страницы. Опубликовать изменения сохраняет черновик всех страниц; Отменить черновик — возвращает сохранённое. Предпросмотр версии показывает выбранную ревизию; публикация добавляет новую. Импорт и экспорт JSON — только настройки."],
["Конструктор: все кнопки","Настройки показывают/скрывают редактор. Тип диаграммы выбирает совместимый renderer; интервалы гистограммы, ширина ядра и цель CUSUM действуют только там, где используются. X/Y, цвет, шрифт, высота, легенда, комментарий — оформление. Предпросмотр проверяет изменения, Сохранить публикует, Откат добавляет прежнюю версию, Сброс — черновик стандартных настроек. Импорт/экспорт JSON переносит настройки. Закладки: Добавить сохраняет имя и текущий фильтр/представление, Открыть показывает, Удалить удаляет выбранную. Строки/сортировка управляют таблицей, ←/→ меняют страницу; Детали открывают наблюдение, CSV выгружает фильтр после публикации."],
["Сравнение и каталог","Другой канал выбирает второй источник без объединения единиц; Δ только при совместимости. Поиск в каталоге фильтрует 119 позиций, статус рендерера отдельно от приёмки. Справка не обещает доступность неподдерживаемых типов."],
["Голос: сценарий и приватность","Выберите текстовую проверку или локальное распознавание с установленным языковым пакетом. Проверить микрофон показывает уровень, выбор устройства действует на тест. Начать распознавание доступно только для локального режима; Остановить и закрытие освобождают микрофон. Кнопки списка команд и текстовая проверка выполняют только разрешённую навигацию, фильтры, темы, язык и помощь. Облако запрещено. Неизвестные команды не выполняются."],
["Что означают числа","Запуск в записи опроса означает расчётные 5 минут работы до времени записи. Последовательные интервалы объединяются, пропуск разделяет расчётные сеансы; он может означать задержку выгрузки, а не закрытие ПО. Часы пользователя объединяются по времени, включая ПК и VDI. Разные пользователи/ПК/ПО считаются по полученным строкам, не по всей сети. Неизвестное не ноль; сегодняшний синтетический день предварительный. Реальные CPU, сессии, лицензии, роли и серверные настройки не подключены."] ],
en:[
["Navigation and toolbar","Overview is the portfolio; software shows users and PCs per product; users shows software and PCs per user; computers shows software and users per PC; analytics shows completeness, percentiles and separate channels. Gear opens settings; question opens searchable help; microphone opens voice controls. RU/EN changes language; theme changes appearance."],
["Scenario: find software and users","Choose By software, dates, POLL and product. Click a rank or heat cell to narrow; Back through filters restores the previous scope; Reset restores defaults. Use wheel or drag to zoom the trend, or +/− and Escape and zoom buttons."],
["Scenario: configure reports","Gear opens the current page settings; use the left navigation for other sections. Ctrl+drag moves a widget in the grid. Chart titles are labels; use the dedicated top filters and table headings to filter displayed rows. Change compatible type, color, font, height, captions, note, visibility and width; choose trend measure. Move cards using Up/Down or drag; dashboard edit mode supports resizing. Reset affects the selected page. Publish saves all draft pages; Discard restores saved state. Preview revision and publish creates a new version; export/import JSON transfers settings only."],
["Designer controls","Settings toggles the editor. Type selects the renderer; bins, kernel bandwidth and CUSUM target apply where applicable. X/Y, color, font, height, legend and comment control presentation. Preview validates, Save publishes, Rollback appends the prior revision, Reset drafts defaults. JSON import/export transfers settings. Bookmark Add saves named scope/view, Open previews, Delete removes selected. Sort/rows and arrows control the table; Details opens an observation; CSV exports filtered rows after publishing."],
["Comparison and catalog","Other channel selects the second source; delta requires comparable metrics and scopes. Search filters all 119 catalog positions; renderer is not acceptance."],
["Voice and privacy","Choose typed test or on-device recognition with an installed language pack. Test microphone displays level; selected device applies to the test only. Start recognition is available only in local mode; Stop or close releases the microphone. Commands are limited to navigation, filters, theme, language and help. Cloud is disabled; unknown requests are rejected."],
["Meaning and limits","POLL estimates five minutes of presence before each timestamp. Adjacent intervals merge; gaps split estimated sessions and can indicate missing uploads. Overlapping PC/VDI time is counted once per user. Distinct identities come from received rows, not a full network inventory. Unknown is not zero; today's fixture is provisional. Real CPU, sessions, licenses, roles and server settings are disconnected."]]};
extraHelp.ru.push(["Фоновые расчёты","В статусной строке отображаются выполняемый этап, время и шкала прогресса. Для известных объёмов показано количество обработанных записей, для остальных — неопределённая шкала. Можно переключать страницы во время расчёта: предыдущий результат не заменит текущий. При ошибке фонового потока ручной локальный расчёт может временно задержать интерфейс. Настройки сравнения и утилит изменяются без перехода на другую страницу."]);
extraHelp.en.push(["Background calculations","The status bar displays the current stage, elapsed time and progress. Known workloads display processed and total records; unknown workloads use indeterminate progress. You can navigate during calculation: an outdated result cannot replace the current page. If a worker fails, explicit local calculation may delay the UI. Comparison and utility settings are edited without navigating away."]);
extraHelp.ru.push(["Исходные данные и утилиты","Исходные данные: переключайте таблицы независимых источников и справочники. Поиск и сортировка по всем строкам до разбивки на страницы. По утилитам — отдельные синтетические события с фильтрами по локации, проекту и утилите, не выводятся из POLL. Аналитика: 24 показателя портфеля; неизвестное обозначается —."]);
extraHelp.en.push(["Source data and utilities","Source data: switch independent source tables and reference snapshots. Search and sort all matching rows before pagination. Utilities: separate synthetic launch events, filter location, project and utility. Analytics: 24 portfolio metrics; unknown shown as —."]);
const chartHelpRu=["Динамика показателя во времени","Сравнение величин повторяющимися символами","Динамика с выделением объёма под линией","Вклад совместимых групп в общий показатель","Сравнение отдельных величин столбцами","Рейтинг категорий горизонтальными полосами","Сопоставление групп по категориям","Состав общего показателя по группам","Доли групп в каждом периоде","Доли единого целого","Доли целого с центральным итогом","Сравнение величин площадями секторов","Циклическое сравнение по направлениям","Иерархическая структура долей","Связь двух числовых переменных","Связь переменных с третьей величиной в размере точки","Интенсивность активности по датам и категориям","Сравнение пар категорий цветом","Профиль нескольких сопоставимых показателей","Потери между последовательными этапами","Вклад изменений в итог","Положение показателя на шкале","Факт относительно цели и диапазонов","Доли категорий площадями прямоугольников","Потоки между источниками и получателями","Открытие максимум минимум закрытие периода","Медиана квартили и выбросы","Иерархия объектов","Сравнение многомерных профилей","Связи между объектами","Выделение значимых точек рассеяния","Изменение состава групп во времени","Частота категорий размером текста","Доля заполнения шкалы","Сравнение величин по трём координатам","Несколько показателей на общей шкале","Пересечения множеств","Связи категорий по кругу","Иерархическое распределение площади","Активность по календарным дням","Распределение точек в трёх измерениях","Заполнение круговой шкалы","Сравнение региональных значений","Расположение наблюдений на карте","Связи географических точек","Географическая плотность","Сравнение групп кругами","Дерево сходства групп","Распределение частот по интервалам","Форма распределения по группам","Изменение между двумя периодами","Разница двух значений категории","Диапазон и границы периода OHLC","Минимум и максимум во времени","Рейтинг радиальными полосами","Интервалы расчётных сеансов","Матрица связей или корреляций","Поверхность значений по двум координатам","Календарные закономерности","Неопределённость оценки при наличии границ","Динамика состава потоков","Связи категориальных признаков","Размеры пересечений множеств","Отклонения в обе стороны от базы","Рейтинг точками на стержнях","Матрица связей объектов","Сравнение распределений групп","Наиболее значимые категории и накопленная доля","Диапазоны значений","Протяжённость интервалов","Сравнение двух групп по категориям","Доли двух категориальных измерений","Разброс отдельных наблюдений","Переходы между категориями","Связи объектов дугами","Изменения ряда по порогу","Пороговые изменения ряда","Оценка плотности распределения","Сравнение величин символами","Круговое расположение связей","Многогрупповые связи по окружности","Потоки между категориальными признаками","Соотношение трёх долей","Горизонтальная иерархия","Связи в матричном виде","Радиальное сравнение категорий","Изменение состава во времени","Пересечения наборов","Связи по группам осей","Совмещение совместимых рядов","Рейтинг с накопленной долей","Динамика нормированных долей","Плотность или цветовое выделение точек","Плановые интервалы и прогресс","Накопленная эмпирическая вероятность","Распределение отдельных точек без наложений","Последовательность событий","Иерархия или сравнение уровней","Форма распределения групп","Плотность точек по шестиугольным ячейкам","Приближённая карта уровней","Сравнение квантилей с эталонным распределением","Контроль стабильности ряда","Оценки с доверительными границами","Сравнение влияния факторов","Изменение удержания групп по возрасту","Сравнение значений точками","Распределение отдельных наблюдений по группам","Остатки относительно модели","Приближённое сравнение совместных долей","Календарная интенсивность","Компактное отображение динамики слоями","Приближённое сравнение регионов","Схематичные географические потоки","Согласованность парных измерений","Распределение с сохранением исходных цифр","Факт относительно цели","Приближённая географическая плотность","Накопленные отклонения от цели"];
let helpSelection=0;
const helpHistory=[];let helpHistoryIndex=-1,helpMode="contents";const helpFavorites=new Set();try{for(const x of JSON.parse(localStorage.getItem("dashspec.help.favorites")||"[]"))if(typeof x==="string")helpFavorites.add(x)}catch{}
let helpContextRequested=false,helpTopicRequested=null;
extraHelp.ru.push(["Мастер карт БД","Настройки → Подключения к БД: укажите утверждённые DBA имена обеих БД, схему, объект и физические колонки; загрузите или скачайте карту pilot.local.json. Пароли не вводятся, соединение не выполняется, сохранение в браузере отсутствует. Фактические метаданные проверяются отдельным setup.py preflight после разрешения DBA."]);
extraHelp.en.push(["Database mapping wizard","Settings → Database connections: enter DBA-approved database, schema, object and physical column names for both databases; import or export pilot.local.json. No credentials, connection or browser persistence. Use setup.py preflight separately after DBA approval."]);
extraHelp.ru.push(["Информационная безопасность — журнал аудита","В настройках «Общие» проверьте состояние локального журнала. Установщик создаёт соседний каталог -audit, либо оператор указывает --audit-dir. Записываются категории действий и результаты серверных запросов без значений фильтров, токенов, SQL, голосового текста и реквизитов БД. Идентификация пользователя не подтверждена; журнал кандидата не является промышленным аудитом. Когда лимит 4 МиБ достигнут, оператор должен архивировать журнал в соответствии с правилами ИБ. Не удаляйте записи без разрешения."]);
extraHelp.en.push(["Information security — audit journal","Check local audit status in General settings. The installer uses a sibling -audit directory or operator-selected --audit-dir. Action categories and server request outcomes are recorded without filters, tokens, SQL, voice text or database credentials. User identity is not verified. This is not production auditing. At the 4 MiB bound the operator must archive records under approved security rules."]);
function renderHelp(){
 const en=lang==="en",L=(ru,eng)=>en?eng:ru,q=$("helpSearch").value.trim().toLowerCase(),nav=$("helpNav"),content=$("helpContent");
 const dbPages=databaseHelp(lang),rawPages=[...detailedHelp[lang],...dbPages,[licenseExercise[lang][0],licenseExercise[lang][1]],...sqlHelpPages(lang).slice(0,1),...tableHelpPages(lang),...helpLessons[lang],...kpiHelp(lang),...extraHelp[lang],...helpPages[lang]];const pages=[...new Map(rawPages.map(p=>[p[0].trim().toLocaleLowerCase(),p])).values()],charts=catalog.map((c,i)=>[c.label,(en?"Required fields: ":chartHelpRu[i]+". Требуемые поля: ")+c.required_fields.join(", ")+". "+c.status]);
 const softwareRoot=[L("Аналитика ПО","Software analytics"),L("Аналитика использования программ: временной диапазон, фильтры ПО, пользователя и компьютера, сводные показатели, рейтинги и диаграммы. Учитывайте источник и полноту наблюдений.","Software usage analytics: date range, software, user and computer filters, summary indicators, rankings and charts. Check source and observation coverage.")],usersRoot=[L("По пользователям","By users"),L("Срез использования программ по пользователям. Используйте период и фильтры для сравнения активности; отсутствие наблюдений не доказывает отсутствие работы.","Software usage by user. Use the period and filters to compare observed activity; missing observations do not prove inactivity.")],computersRoot=[L("По компьютерам","By computers"),L("Срез наблюдений по компьютерам и установленному программному обеспечению. Сопоставляйте устройства в пределах одного источника и периода.","Observations by computer and installed software. Compare devices within the same source and period.")],sourcesRoot=[L("Исходные данные","Source data"),L("Просмотр исходных наблюдений и сведений об источниках. Проверяйте происхождение, период, предварительный статус и полноту данных перед выводами.","Inspect raw observations and source metadata. Check provenance, period, provisional status and coverage before drawing conclusions.")],utilitiesRoot=[L("По утилитам","By utilities"),L("Анализ зарегистрированных запусков утилит. Число запусков не является длительностью использования и само по себе не определяет потребность в лицензиях.","Analysis of recorded utility launches. Launch counts are not usage duration and do not by themselves establish license demand.")],utilityRoot=[L("Аналитика утилит","Utility analytics"),L("Анализ вызовов утилит: число записей, уникальные пользователи и компьютеры, распределение по проектам, продуктам и датам. Число вызовов не равно длительности работы или числу лицензий. Проверяйте полноту источника и фильтры. SQL: utility_usage.","Analyze utility calls: record counts, distinct users and devices, breakdown by project, product and date. Calls are not duration or license demand. Check source coverage and filters. SQL: utility_usage.")],utilitySourcesRoot=[L("Исходные данные утилит","Utility source data"),L("Проверка исходных событий запуска утилит и их полей. Отдельно проверяйте дубли, временные метки и соответствие пользователя и компьютера.","Inspect raw utility launch events and fields. Check duplicates, timestamps, and user/computer identity mapping separately.")];const designerRoot=[L("Конструктор диаграмм","Chart designer"),L("Полное руководство по настройке и построению диаграмм.","Complete guide to chart construction and settings.")];const designerTopics=pages.filter(x=>/^(Конструктор|Chart designer|Designer)/.test(x[0]));const programsRoot=[L("По программам","By software"),L("Отчёты по программам: активность, пики одновременного присутствия, расчётные сеансы POLL и оценка потребности в лицензиях.","Software reports: activity, concurrent presence peaks, estimated POLL sessions and license demand.")],agentRoot=[L("Параметры агента","Agent settings"),L("Настройки сбора наблюдений и диагностика агента.","Observation collection settings and agent diagnostics.")],compareRoot=[L("Сравнение источников","Source comparison"),L("Сравнивайте совместимые наблюдения за одинаковые периоды и проверяйте полноту источников.","Compare compatible observations over matching periods and check source coverage.")];const reportRoots=[programsRoot,usersRoot,computersRoot,softwareRoot,sourcesRoot,utilitiesRoot,utilityRoot,utilitySourcesRoot],toolRoots=[agentRoot,designerRoot,compareRoot];const all=[...new Map([...reportRoots,...pages,...toolRoots,[L("Учебный курс — проверка знаний","Learning course — knowledge check"),L("Пройдите тест после изучения практикума по лицензиям и статистике.","Complete the test after studying the license and statistics exercises.")],[L("Каталог диаграмм","Chart catalog"),""]].map(p=>[p[0].trim().toLocaleLowerCase(),p])).values()],last=all.length-1;
 if(helpContextRequested){helpContextRequested=false;helpSelection=contextHelpIndex(view,all,lang)}if(helpTopicRequested==="sql"){helpTopicRequested=null;helpSelection=all.findIndex(p=>p[0].startsWith(en?"SQL console — Purpose":"Консоль SQL-запросов — Назначение"))}
 if(helpTopicRequested){const topic=tableTopics[helpTopicRequested];helpTopicRequested=null;if(topic){const title=L("Аналитика — таблица: ","Analytics — table: ")+topic[en?1:0];const i=all.findIndex(p=>p[0]===title);if(i>=0)helpSelection=i}}
 const sqlRoot=pages.find(p=>p[0].startsWith(en?"SQL console — Purpose":"Консоль SQL-запросов — Назначение"));const matches=all.map((pair,i)=>({pair,i})).filter(x=>x.pair.join(" ").toLowerCase().includes(q)||(x.pair===sqlRoot&&sqlHelpPages(lang).some(p=>p.join(" ").toLowerCase().includes(q)))||(x.i===last&&charts.some(c=>c.join(" ").toLowerCase().includes(q))));
 const appendHighlighted=(parent,value)=>{if(!q){parent.append(document.createTextNode(value));return}let start=0,index;const lower=value.toLowerCase();while((index=lower.indexOf(q,start))>=0){parent.append(document.createTextNode(value.slice(start,index)),el("mark",value.slice(index,index+q.length)));start=index+q.length}parent.append(document.createTextNode(value.slice(start)))};
 const rich=(parent,value)=>{const re=/\[\[([^\]]+)\]\]/g;let pos=0;for(const m of value.matchAll(re)){appendHighlighted(parent,value.slice(pos,m.index));const b=el("button",m[1],"help-button-example");b.type="button";b.disabled=true;parent.append(b);pos=m.index+m[0].length}appendHighlighted(parent,value.slice(pos))};
 function show(){content.replaceChildren();const pair=all[helpSelection];if(!pair){content.append(el("p",L("Разделы не найдены","No matching topics")));$("helpFavorite").disabled=true;return}$("helpFavorite").disabled=false;const crumb=el("p",L("Справка","Help")+" › "+pair[0],"help-breadcrumb");content.append(crumb,el("h2",pair[0]));if(pair===designerRoot){const p=el("p");rich(p,pair[1]);content.append(p);for(const topic of designerTopics){const section=el("section",undefined,"help-article-section"),body=el("p");rich(body,topic[1]);section.append(el("h3",topic[0]),body);content.append(section)}}else if(pair===utilityRoot){const p=el("p");rich(p,pair[1]);content.append(p);for(const topic of [...analyticsHelpTopics(pages,"utilities")]){const h=el("h3",topic[0]),b=el("p");rich(b,topic[1]);content.append(h,b)}}else if(pair===softwareRoot||(pair[0].startsWith("Аналитика — назначение")||pair[0].startsWith("Analytics — methods"))){const intro=el("p");rich(intro,pair[1]);content.append(intro);for(const topic of [...analyticsHelpTopics(pages,"software")]){const section=el("section",undefined,"help-article-section");section.append(el("h3",topic[0]));const p=el("p");rich(p,topic[1]);section.append(p);content.append(section)} }else if((pair[0].startsWith("Консоль SQL-запросов")||pair[0].startsWith("SQL console —"))){const p=el("p");rich(p,pair[1]);content.append(p);const topics=sqlHelpPages(lang).slice(1),groups=sqlHelpGroups[lang],jump=el("div",undefined,"report-toolbar");content.append(jump);for(let g=0;g<groups.length;g++){const items=topics.filter(t=>(isSqlHelpExample(t[1])?sqlHelpGroup(t[1]):0)===g);if(!items.length)continue;const heading=el("h3",groups[g]);heading.id="sql-help-group-"+g;heading.tabIndex=-1;const button=el("button",groups[g]);button.type="button";button.onclick=()=>{heading.scrollIntoView({block:"start"});heading.focus({preventScroll:true})};jump.append(button);content.append(heading);for(const topic of items){const section=el("section",undefined,"help-article-section");section.append(el("h3",topic[0]));const body=el("p");rich(body,topic[1]);section.append(body);if(isSqlHelpExample(topic[1])){body.replaceChildren(el("pre",topic[1]));const copy=el("button",L("Копировать SQL","Copy SQL"));copy.onclick=async()=>{try{await navigator.clipboard.writeText(topic[1]);copy.textContent=L("Скопировано","Copied")}catch{copy.textContent=L("Выделите и скопируйте текст","Select and copy text")}};section.append(copy);const insert=el("button",L("Вставить в консоль","Insert into console"));insert.onclick=()=>document.dispatchEvent(new CustomEvent("dashspec-sql-insert",{detail:{sql:topic[1],run:false}}));const execute=el("button",L("Выполнить пример","Run example"));execute.onclick=()=>document.dispatchEvent(new CustomEvent("dashspec-sql-insert",{detail:{sql:topic[1],run:true}}));section.append(insert,execute);const r=sqlPreviewResults[topic[1]];if(r?.headers){section.append(el("h4",L("Пример результата (условные данные)","Example result (synthetic data)")));const t=el("table"),head=el("tr");r.headers.forEach(k=>head.append(el("th",k)));t.append(head);for(const row of r.rows){const tr=el("tr");row.forEach(v=>tr.append(el("td",v==null?"NULL":String(v))));t.append(tr)}section.append(t);if(!r.rows.length)section.append(el("p",L("Нет строк на демонстрационных данных","No rows in synthetic data")))}else if(r?.error)section.append(el("p",L("Пример требует проверки: ","Example requires verification: ")+r.error))}content.append(section)}}}else if(helpSelection===last){const list=el("div",undefined,"help-chart-list");for(const c of charts.filter(c=>!q||c.join(" ").toLowerCase().includes(q))){const entry=catalog.find(x=>x.label===c[0]);if(!entry)continue;const d=el("details"),s=el("summary",entry.id+" · "+c[0]);d.append(s);const passport=chartPassport(entry,catalog.indexOf(entry),chartHelpRu[catalog.indexOf(entry)]||"",lang);for(const [heading,value] of chartPassportSections(passport,lang)){const h=el("h4",heading),p=el("p");rich(p,value);d.append(h,p)}const actions=el("div",undefined,"help-chart-actions");const preview=el("button",L("Открыть предпросмотр","Open preview"));preview.type="button";preview.disabled=!["fixture-renderer","technical-renderer"].includes(entry.status);preview.onclick=()=>{$("helpDialog").close();showView("catalog",()=>previewCatalog(entry))};actions.append(preview);d.append(actions);const demo=el("div",undefined,"help-demo");d.append(demo);let loaded=false;d.addEventListener("toggle",()=>{if(!d.open||loaded||preview.disabled)return;loaded=true;try{const {candidate,profile}=readCatalogStyle(entry,catalog,settings.theme),technical=entry.status==="technical-renderer",scope=technical?{rows:technicalFixture(entry.renderer)}:chooseCatalogScope(editorData,entry,candidate);const controls=el("div",undefined,"help-demo-controls"),body=el("div");demo.append(controls,body);const draw=mode=>{body.replaceChildren();if(mode==="data"){const rows=scope.rows.slice(0,30),t=el("table"),head=el("tr"),keys=Object.keys(rows[0]||{});keys.forEach(k=>head.append(el("th",k)));t.append(head);for(const row of rows){const tr=el("tr");keys.forEach(k=>tr.append(el("td",typeof row[k]==="object"?JSON.stringify(row[k]):String(row[k]??"—"))));t.append(tr)}body.append(el("p",L("Первые 30 строк / всего: ","First 30 rows / total: ")+scope.rows.length),t);return}if(mode==="result"){body.append(el("p",L("Число входных записей: ","Input records: ")+scope.rows.length),el("p",passport.reading),el("p",passport.limit));return}const canvas=el("canvas"),matrix=el("div"),meta=el("p"),txt=el("p");canvas.style.width="100%";canvas.style.height="240px";body.append(canvas,matrix,meta,txt);if(technical){const w=Math.max(280,body.clientWidth),h=240;canvas.width=w;canvas.height=h;drawSpecial(canvas.getContext("2d"),prepareSpecial(entry.renderer,scope.rows,{threshold:profile.threshold,reversalBoxes:profile.reversalBoxes}),w,h,candidate);meta.textContent=technicalNotice()}else renderChart(scope.rows,{...candidate,chartHeight:240},scope.f,{chart:canvas,matrix,chartMeta:meta,chartText:txt})};for(const [mode,label] of [["chart",L("Пример","Example")],["data",L("Исходные данные","Source data")],["result",L("Результат","Result")]]){const b=el("button",label);b.type="button";b.onclick=()=>{try{draw(mode)}catch(e){body.replaceChildren(el("p",String(e.message)))}};controls.append(b)}draw("chart")}catch(e){demo.append(el("p",L("Пример недоступен: ","Example unavailable: ")+e.message))}});list.append(d)}content.append(list)}else{const p=el("p");if(dbPages.some(x=>x[0]===pair[0]))p.classList.add("help-db-guide");rich(p,pair[1]);content.append(p);if(pair[0]===licenseExercise[lang][0]){const calc=el("section",undefined,"help-license-calculator"),title=el("h3",L("Калькулятор — изменяйте исходные данные","Calculator — edit input values"));calc.append(title);const fields=[];for(const [label,value,min,max] of [[L("Закуплено лицензий","Purchased licenses"),100,0,100000],[L("Годовой максимум","Annual maximum"),42,0,100000],[L("Расчётный прогноз","Forecast"),55,0,100000],[L("Дней использования","Usage days"),18,0,366]]){const wrap=el("label",label),input=el("input");input.type="number";input.min=min;input.max=max;input.step="1";input.value=value;wrap.append(input);calc.append(wrap);fields.push(input)}const out=el("div",undefined,"help-license-results"),run=el("button",L("Рассчитать","Calculate"));const update=()=>{const [purchased,peak,forecast,days]=fields.map(x=>Math.max(0,Math.min(Number(x.max),Math.floor(Number(x.value)||0))));const support=peak<purchased*.5?Math.ceil(peak*1.05):purchased;const extra=Math.max(0,forecast-purchased);out.replaceChildren(el("p",L("Количество для ТП: ","Support quantity: ")+support),el("p",L("Докупить по прогнозу: ","Additional purchase by forecast: ")+extra),el("p",days<30?L("Рекомендация: рассмотреть аренду на месяц.","Recommendation: consider monthly rental."):L("Рекомендация: аренда по правилу менее 30 дней не требуется.","Recommendation: rental rule (<30 days) not triggered.")));try{localStorage.setItem("dashspec.help.licenseCalc",JSON.stringify({purchased,peak,forecast,days,support,extra}))}catch{}};run.onclick=update;calc.append(run,out);content.append(calc);try{const saved=JSON.parse(localStorage.getItem("dashspec.help.licenseCalc")||"null");if(saved)[saved.purchased,saved.peak,saved.forecast,saved.days].forEach((v,i)=>fields[i].value=v)}catch{}update()}if(helpSelection===last-1){const answers=[],form=el("div",undefined,"help-quiz"),result=el("p");quiz.forEach((item,i)=>{const labels=item[lang],field=el("fieldset");const topic=i<6?L("Основы","Fundamentals"):i<15?L("SQL","SQL"):i<24?L("Аналитика","Analytics"):L("Лицензирование","Licensing"),level=i<10?L("Начальный","Beginner"):i<22?L("Средний","Intermediate"):L("Продвинутый","Advanced");field.append(el("legend",(i+1)+". ["+topic+" · "+level+"] "+labels[0]));labels.slice(1).forEach((label,j)=>{const l=el("label"),radio=el("input");radio.type="radio";radio.name="helpQuiz"+i;radio.onchange=()=>{answers[i]=j};l.append(radio,document.createTextNode(label));field.append(l)});form.append(field)});const savedKey="dashspec.help.quiz."+lang;try{const saved=JSON.parse(localStorage.getItem(savedKey)||"null");if(saved?.answers) saved.answers.forEach((v,i)=>{if(Number.isInteger(v)&&v>=0&&v<3){answers[i]=v;const radios=form.querySelectorAll("input[name=helpQuiz"+i+"]");if(radios[v])radios[v].checked=true}})}catch{}const check=el("button",L("Проверить ответы","Check answers"));check.onclick=()=>{const score=scoreQuiz(answers);result.textContent=L("Правильных ответов: ","Correct answers: ")+score+" / "+quiz.length+" · "+(score===quiz.length?L("Отлично!","Excellent!"):L("Повторите ошибки и попробуйте снова.","Review incorrect answers and retry."));try{localStorage.setItem(savedKey,JSON.stringify({answers,score,total:quiz.length,at:new Date().toISOString()}))}catch{}};form.append(check,result);content.append(form)}}const related=el("div",undefined,"help-related");related.append(el("h3",L("См. также","See also")));for(const [j,p] of all.entries()){if(j===helpSelection||!(/^(Аналитика|Analytics|Конструктор|Chart designer)/.test(pair[0])&&p[0].split(" ")[0]===pair[0].split(" ")[0]))continue;if(related.children.length>5)break;const link=el("button",p[0]);link.onclick=()=>select(j);related.append(link)}if(related.children.length>1)content.append(related);$("helpFavorite").textContent=helpFavorites.has(pair[0])?"★":"☆";content.scrollTop=0;for(const b of nav.querySelectorAll("button[data-help-index]")){const active=Number(b.dataset.helpIndex)===helpSelection;b.classList.toggle("active",active);if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")}}
 function select(i,record=true){for(const b of nav.querySelectorAll("button[data-help-term].active")){b.classList.remove("active");b.removeAttribute("aria-current")}helpSelection=i;if(record){helpHistory.splice(helpHistoryIndex+1);helpHistory.push(i);helpHistoryIndex=helpHistory.length-1}show();$("helpBack").disabled=helpHistoryIndex<=0;$("helpForward").disabled=helpHistoryIndex>=helpHistory.length-1}
 nav.replaceChildren();const indexEntries=helpMode==="index"?buildHelpIndex(all,lang,q):[];const groups=helpMode==="favorites"?[[L("Избранное","Favorites"),matches.filter(x=>helpFavorites.has(x.pair[0]))]]:q?[[L("Результаты поиска","Search results"),matches.slice().sort((a,b)=>a.pair[0].localeCompare(b.pair[0],lang))]]:(()=>{const used=new Set(),findRoot=root=>matches.find(x=>x.pair[0].trim().toLocaleLowerCase()===root[0].trim().toLocaleLowerCase()),roots=reportRoots.map(findRoot).filter(Boolean),tools=[findRoot(agentRoot),matches.find(x=>x.i===last),findRoot(designerRoot),findRoot(compareRoot)].filter(Boolean);const dbTopics=matches.filter(x=>dbPages.some(p=>p[0]===x.pair[0]));dbTopics.forEach(x=>used.add(x.i));tools.forEach(x=>used.add(x.i));roots.forEach(x=>used.add(x.i));return [[L("ПО","Software"),reportRoots.slice(0,5).map(findRoot).filter(Boolean)],[L("Утилиты","Utilities"),reportRoots.slice(5).map(findRoot).filter(Boolean)],[L("Инструменты","Tools"),tools],[L("Подключение к БД","Database connections"),dbTopics],[L("Дополнительная справка","Additional help"),matches.filter(x=>!used.has(x.i)&&x.i!==last&&!analyticsHelpDomain(x.pair[0]))]]})();
 nav.classList.toggle("help-subject-index",helpMode==="index");
 nav.setAttribute("aria-label",helpMode==="index"?L("Предметный указатель","Subject index"):L("Разделы справки","Help topics"));
 $("helpContents").setAttribute("aria-pressed",String(helpMode==="contents"));
 $("helpIndex").setAttribute("aria-pressed",String(helpMode==="index"));
 $("helpIndex").textContent=en?"A–Z":"А–Я";$("helpIndex").title=L("Предметный указатель","Subject index");$("helpIndex").setAttribute("aria-label",$("helpIndex").title);
 $("helpFavorites").setAttribute("aria-pressed",String(helpMode==="favorites"));
 $("helpSearch").placeholder=helpMode==="index"?L("Найти термин","Find a term"):L("Поиск по справке","Search help");
 if(helpMode==="index"){
  let letter="";
  for(const entry of indexEntries){
   if(letter!==entry.letter){letter=entry.letter;nav.append(el("h3",letter))}
   const b=el("button",entry.term);b.type="button";b.dataset.helpTerm=entry.term;b.title=entry.targets.map(i=>all[i][0]).join("\n");
   b.onclick=()=>{
    select(entry.targets[0]);
    for(const old of nav.querySelectorAll("button.active"))old.classList.remove("active");
    b.classList.add("active");b.setAttribute("aria-current","true");
    if(entry.targets.length>1){
     const list=el("section",undefined,"help-index-targets");
     list.append(el("h3",L("Статьи по термину: ","Topics for: ")+entry.term));
     for(const i of entry.targets){const link=el("button",all[i][0]);link.type="button";link.onclick=()=>{select(i);b.classList.add("active");b.setAttribute("aria-current","true");content.prepend(list)};list.append(link)}
     content.prepend(list);
    }
   };
   nav.append(b);
  }
  if(!indexEntries.length)nav.append(el("p",L("Термины не найдены","No terms found")));
 }else for(const [label,items] of groups){if(!items.length)continue;if(label)nav.append(el("h3",label));for(const {pair,i} of items){const b=el("button",pair[0]);b.type="button";b.dataset.helpIndex=String(i);b.onclick=()=>select(i);nav.append(b)}}
 $("helpBack").onclick=()=>{if(helpHistoryIndex>0)select(helpHistory[--helpHistoryIndex],false)};$("helpForward").onclick=()=>{if(helpHistoryIndex<helpHistory.length-1)select(helpHistory[++helpHistoryIndex],false)};$("helpHome").onclick=()=>{$("helpSearch").value="";helpSelection=0;renderHelp()};$("helpFavorite").onclick=()=>{const title=all[helpSelection]?.[0];if(!title)return;if(helpFavorites.has(title))helpFavorites.delete(title);else helpFavorites.add(title);try{localStorage.setItem("dashspec.help.favorites",JSON.stringify([...helpFavorites]))}catch{}renderHelp()};$("helpFavorites").onclick=()=>{helpMode="favorites";renderHelp()};$("helpPrint").onclick=()=>window.print();$("helpExport").onclick=()=>{const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));const body=all.flatMap((p,i)=>(p===sqlRoot?[p,...sqlHelpPages(lang).slice(1)]:[p]).map((pair,j)=>[pair,i,j])).map(([[title,text],i,j])=>{const r=sqlPreviewResults[text];return `<article id="help-topic-${i}-${j}"><h2>${esc(title)}</h2>${r?.headers?`<pre>${esc(text)}</pre><h3>${esc(L("Пример результата (условные данные)","Example result (synthetic data)"))}</h3><table><thead><tr>${r.headers.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${r.rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v??"NULL")}</td>`).join("")}</tr>`).join("")}</tbody></table>`:`<p>${esc(text)}</p>`}</article>`}).join("")+catalog.map((entry,i)=>{const p=chartPassport(entry,i,chartHelpRu[i]||"",lang);return `<article><h2>${esc(entry.id+" · "+entry.label)}</h2>${chartPassportSections(p,lang).map(([h,v])=>`<h3>${esc(h)}</h3><p>${esc(v)}</p>`).join("")}</article>`}).join("");const subjectIndex=buildHelpIndex(all,lang).map(e=>`<details><summary>${esc(e.term)}</summary><ul>${e.targets.map(i=>`<li><a href="#help-topic-${i}-0">${esc(all[i][0])}</a></li>`).join("")}</ul></details>`).join("");const doc=`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DashSpec Help</title><style>body{font:16px/1.6 system-ui;max-width:1000px;margin:32px auto;padding:0 20px;color:#222}article{border-bottom:1px solid #ddd;padding:12px 0}h1,h2{line-height:1.25}code{background:#eee;padding:2px 4px}table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 8px}pre,p{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>DashSpec — ${esc(L("Справка","Help"))}</h1><nav><h2>${esc(L("Предметный указатель","Subject index"))}</h2>${subjectIndex}</nav>${body}</html>`;const url=URL.createObjectURL(new Blob([doc],{type:"text/html;charset=utf-8"}));const link=el("a");link.href=url;link.download="DashSpec-Help-"+lang+".html";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};$("helpContents").onclick=()=>{helpMode="contents";$("helpSearch").value="";renderHelp()};$("helpIndex").onclick=()=>{helpMode="index";$("helpSearch").value="";renderHelp()};
 if(helpMode!=="index"&&!matches.some(x=>x.i===helpSelection))helpSelection=matches[0]?.i??-1;
 if(helpMode==="index"&&(helpSelection<0||helpSelection>=all.length))helpSelection=indexEntries[0]?.targets[0]??0;select(helpSelection,helpHistory[helpHistoryIndex]!==helpSelection);
}

extraHelp.ru.push(["Параметры агента и каталог","Политика агента редактируется только как локальное предложение; не отправляется агенту. В каталоге кнопка Просмотр открывает реальный реализованный тип на совместимых синтетических данных; ссылка Референс ведёт к исходному прототипу. Тепловая карта по умолчанию показывает целое число начал расчётных сеансов, не фактических запусков."]);
extraHelp.en.push(["Agent parameters and catalog","Agent policy is a local proposal, not deployed. Preview opens an implemented chart with compatible fixture data; reference links to original prototype. Heatmap defaults to integer estimated session starts, not actual launches."]);
function setLanguage(){installFilterSearch();applyDimensionVisibility();refreshDimensionPickers();
  document.documentElement.lang=lang;try{if($("helpDialog").open)renderHelp()}catch(e){console.error("Help initialization failed",e);$("helpContent").textContent=String(e.message)}
  for(const [id,k] of [["openSettings","settings"],["openHelp","helpShort"],["openVoice","voice"]]){$(id).title=tr(k);$(id).setAttribute("aria-label",tr(k))}

  document.querySelectorAll("[data-i]").forEach(node=>node.textContent=tr(node.dataset.i));sourceModeNotice();
  $("title").textContent=tr(view==="overview"?"title":view);$("subtitle").textContent=tr(view==="editor"?"editorSubtitle":"reportSubtitle");
  $("maturity").textContent=tr("snapshot")+": "+(view==="overview"?"2026-12-26":data.business_day)+" · ";$("maturity").title=tr("provisional");
  for(const id of ["product","user","device"])if($(id).options.length)$(id).options[0].textContent=tr("all");
 $("channel").title=view==="overview"?(lang==="ru"?"Обзор показывает POLL и вызовы утилит раздельно":"Overview shows POLL and utility calls separately"):"";
}
function syncControls(){
  $("chartHeight").value=settings.chartHeight;$("annotation").value=settings.annotation;
  $("chartType").value=settings.chart;$("color").value=settings.color;$("font").value=settings.fontSize;$("bins").value=settings.bins;
  $("densityBandwidth").value=settings.densityBandwidth??"";$("cusumTarget").value=settings.cusumTarget??"";$("bulletTarget").value=settings.bulletTarget;
  $("xlabel").value=settings.xLabel;$("ylabel").value=settings.yLabel;$("legend").checked=settings.legend;
  $("theme").value=settings.theme;$("pageSize").value=String(settings.pageSize);
}
const optionalNumber=id=>$(id).value===""?null:Number($(id).value);
function draft(){return validateSettings({chartHeight:Number($("chartHeight").value),annotation:$("annotation").value,densityBandwidth:optionalNumber("densityBandwidth"),cusumTarget:optionalNumber("cusumTarget"),bulletTarget:optionalNumber("bulletTarget"),chart:$("chartType").value,color:$("color").value,fontSize:Number($("font").value),bins:Number($("bins").value),xLabel:$("xlabel").value,yLabel:$("ylabel").value,legend:$("legend").checked,theme:$("theme").value,pageSize:Number($("pageSize").value)},catalog)}
const bookmarkKey="dashspec.fixture.bookmarks.v1";
function refreshBookmarks(){
  replaceChildren("bookmarkList",bookmarks.map(b=>new Option(b.name,b.name)));
  $("loadBookmark").disabled=$("deleteBookmark").disabled=!bookmarks.length;
}
function readBookmarks(){
  const raw=localStorage.getItem(bookmarkKey);
  return raw?decodeBookmarks(raw,editorData,catalog):[];
}
function persistBookmarks(items){
  const raw=encodeBookmarks(items,editorData,catalog);localStorage.setItem(bookmarkKey,raw);
  bookmarks=items;refreshBookmarks();
}
function validateView(candidate,f){
  const entry=catalog.find(x=>x.id===candidate.chart),rows=filterRows(data,f);
  assertCompatibleChartRows(rows,{matrix:["matrix","multi-series"].includes(entry.dataset_shape)});
  if(multiTypes.includes(entry.renderer))prepareMulti(entry.renderer,rows);
  if(extraTypes.includes(entry.renderer))prepareExtra(entry.renderer,rows);
  if(rows.some(r=>r.value!==null)&&Object.hasOwn(advancedTypes,entry.renderer)){
    const model=prepareAdvanced(entry.renderer,rows,candidate);
    if(entry.renderer==="beeswarm")layoutBeeswarm(model.points,Math.max(280,$("chart").clientWidth)-80,candidate.chartHeight-77);
  }
  return candidate;
}
function applyFilters(next){
 void auditAction("filter_change");
  next=normalizeFilterPreset(next);
  if(![...$("channel").options].some(o=>o.value===next.channel)||dimensionIds.some(id=>!scopeAvailable($(id),next[id])))throw Error("Filter scope unavailable");
  for(const [id,v] of Object.entries(next)){if(dimensionIds.includes(id))selectDimension($(id),v);else $(id).value=v;}
  applyDimensionVisibility();refreshDimensionPickers();
  page=0;
}
function refreshDrill(){
  $("drillBack").disabled=!drillStack.length;

}
function pushDrill(next){
  const current=filters();
  if(JSON.stringify(current)===JSON.stringify(next))return;
  if(drillStack.length>=30)throw Error("Drill history limit reached");
  applyFilters(next);drillStack.push(current);render();
}
function selectObservation(r){try{pushDrill(drillObservation(data,filters(),r))}catch(e){error(e)}}
function applyBookmark(item){
  validateView(item.settings,item.filters);
  // Verify every select option before altering any filters.
  if(![...$("channel").options].some(o=>o.value===item.filters.channel)||dimensionIds.some(id=>!scopeAvailable($(id),item.filters[id])))throw Error("Bookmark scope unavailable");
  applyFilters(item.filters);drillStack=[];
  settings=item.settings;previewing=true;page=0;syncControls();showView("editor");
}
function persist(next){
  if(next.length>100)throw Error("History limit reached");
  localStorage.setItem("dashspec.fixture.history.v1",JSON.stringify(next));
  history=next;settings=history.at(-1).settings;previewing=false;syncControls();render();
}
function chart(rows){renderChart(rows,settings,filters(),{chart:$("chart"),matrix:$("matrix"),chartMeta:$("chartMeta"),chartText:$("chartText")},selectObservation)}
function renderChart(rows,settings,scope,targets,onDrill=null){
  const $=id=>targets[id];
  const entry=catalog.find(x=>x.id===settings.chart);
  $("chartMeta").textContent=entry.label+" · "+channels[scope.channel].metric+" · "+tr("fixture");
  $("chartText").textContent="";
  const matrix=entry.dataset_shape==="matrix",extra=extraTypes.includes(entry.renderer),multi=multiTypes.includes(entry.renderer);$("chart").hidden=matrix;$("matrix").hidden=!matrix;$("matrix").replaceChildren();$("chart").width=$("chart").width;assertCompatibleChartRows(rows,{matrix:matrix||multi||extra});
  if(matrix){
    const days=[...new Set(rows.map(r=>r.period.from))].sort(),products=[...new Set(rows.map(r=>r.dimensions.product_id))].sort();
    const lookup=new Map(rows.map(r=>[r.dimensions.product_id+"|"+r.period.from,r]));
    const max=Math.max(1,...rows.filter(r=>r.value!==null).map(r=>r.value));
    const t=el("table"),head=el("tr");head.append(el("th",tr("product")));days.forEach(d=>head.append(el("th",d.slice(8,10)+"."+d.slice(5,7))));
    const thead=el("thead");thead.append(head);t.append(thead);const body=el("tbody");
    products.forEach(p=>{const r=el("tr");cell(r,p);days.forEach(d=>{
      const x=lookup.get(p+"|"+d);const c=el("td",fmt(x?.value),"matrix-cell");if(x?.value!==null&&x?.value!==undefined){c.style.backgroundColor=settings.color+Math.round(35+220*x.value/max).toString(16).padStart(2,"0");c.title=tr("dayStatus")+": "+tr(x.day_status)}if(x&&onDrill){const b=el("button",fmt(x.value));b.className="matrix-drill";b.setAttribute("aria-label",tr("drill")+" "+p+" "+d);b.onclick=()=>onDrill(x);c.replaceChildren(b)}r.append(c)});body.append(r)});
    t.append(body);$("matrix").replaceChildren(t);if(!rows.length)$("chartText").textContent=tr("empty");return;
  }
  const canvas=$("chart"),width=Math.max(280,canvas.clientWidth),height=settings.chartHeight,ratio=window.devicePixelRatio||1;
  canvas.style.height=height+"px";canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  const ctx=canvas.getContext("2d");ctx.scale(ratio,ratio);
  const css=getComputedStyle(document.documentElement),fg=css.getPropertyValue("--muted").trim(),line=css.getPropertyValue("--line").trim();
  ctx.font=settings.fontSize+"px system-ui";ctx.fillStyle=fg;ctx.strokeStyle=line;
  if(extra){$("chartText").textContent=drawExtra(ctx,width,height,prepareExtra(entry.renderer,rows),settings,{fg,line,unit:channels[scope.channel].unit,tr});return}
  if(multi){
    const model=prepareMulti(entry.renderer,rows),result=drawMulti(ctx,width,height,model,settings,{fg,line,unit:channels[scope.channel].unit,tr});
    $("chartText").textContent=result.text;
    if(result.legend.length){const legend=el("span",undefined,"report-toolbar");for(const item of result.legend){const swatch=el("span",undefined,"quality-dot");swatch.style.background=item.color;legend.append(swatch,el("span",item.name))}$("chartText").append(legend)}
    return;
  }
  if(!rows.length||dimensionValues(scope.product).length!==1){$("chartText").textContent=tr(rows.length?"chooseProduct":"empty");return}
  const known=rows.filter(x=>x.value!==null);if(!known.length){$("chartText").textContent=tr("unknown");return}
  if(Object.hasOwn(advancedTypes,entry.renderer)){
    const model=prepareAdvanced(entry.renderer,rows,settings);
    $("chartText").textContent=drawAdvanced(ctx,width,height,entry.renderer,model,settings,{fg,line,unit:channels[scope.channel].unit,tr});
    return;
  }
  if(entry.renderer==="histogram"){
    const dist=histogram(rows.map(r=>r.value),settings.bins),left=58,right=width-22,top=28,bottom=height-42;
    const n=dist.bins.length,w=(right-left)/n,maxCount=Math.max(1,...dist.bins.map(b=>b.count));
    for(let i=0;i<n;i++){
      const b=dist.bins[i],h=(bottom-top)*b.count/maxCount;
      ctx.fillStyle=settings.color;ctx.fillRect(left+i*w+1,bottom-h,Math.max(1,w-2),h);
      ctx.fillStyle=fg;if(i%Math.max(1,Math.ceil(n/6))===0)ctx.fillText(Number(b.lower.toPrecision(4)),left+i*w,bottom+18);
    }
    ctx.fillStyle=fg;ctx.fillText(String(maxCount),4,top+4);ctx.fillText("0",4,bottom+4);
    ctx.fillText(settings.xLabel||channels[scope.channel].unit,left,height-5);
    ctx.fillText(settings.yLabel||tr("frequency"),left,16);
    if(settings.legend){ctx.fillStyle=settings.color;ctx.fillRect(right-105,7,9,9);ctx.fillStyle=fg;ctx.fillText(tr("frequency"),right-90,16)}
    $("chartText").textContent=dist.bins.map(b=>Number(b.lower.toPrecision(4))+"–"+Number(b.upper.toPrecision(4))+": "+b.count).join(" · ")+" · "+tr("unknown")+": "+dist.missing+" · "+tr("provisional")+": "+rows.filter(r=>r.day_status==="provisional").length;
    return;
  }
  if(["ecdf","box"].includes(entry.renderer)){
    const values=rows.map(r=>r.value),left=58,right=width-22,top=28,bottom=height-42;
    const dist=entry.renderer==="ecdf"?ecdf(values):boxSummary(values);
    const min=entry.renderer==="ecdf"?dist.points[0].x:dist.summary.min,max=entry.renderer==="ecdf"?dist.points.at(-1).x:dist.summary.max;
    const x=v=>min===max?(left+right)/2:left+(right-left)*(v-min)/(max-min);
    ctx.strokeStyle=line;ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.lineTo(right,bottom);ctx.stroke();
    ctx.fillStyle=fg;const tick=v=>{ctx.fillText(String(Number(v.toPrecision(4))),Math.min(right-22,x(v)),bottom+18)};
    if(entry.renderer==="ecdf"){
      const y=p=>bottom-(bottom-top)*p;
      for(let i=0;i<=4;i++){ctx.fillStyle=fg;ctx.fillText(String(i/4),4,y(i/4)+4)}
      ctx.strokeStyle=settings.color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left,bottom);
      let prev=0;for(const p of dist.points){ctx.lineTo(x(p.x),y(prev));ctx.lineTo(x(p.x),y(p.fraction));prev=p.fraction}
      ctx.lineTo(right,y(1));ctx.stroke();
      ctx.fillStyle=fg;ctx.fillText(settings.yLabel||tr("fraction"),left,16);
      $("chartText").textContent=dist.points.map(p=>Number(p.x.toPrecision(4))+": "+Number((100*p.fraction).toFixed(2))+"%").join(" · ");
    }else{
      const b=dist.summary,mid=(top+bottom)/2,h=(bottom-top)/5;
      ctx.strokeStyle=settings.color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x(b.lower),mid-h/2);ctx.lineTo(x(b.lower),mid+h/2);ctx.moveTo(x(b.lower),mid);ctx.lineTo(x(b.q1),mid);ctx.moveTo(x(b.q3),mid);ctx.lineTo(x(b.upper),mid);ctx.moveTo(x(b.upper),mid-h/2);ctx.lineTo(x(b.upper),mid+h/2);ctx.stroke();
      ctx.fillStyle=settings.color+"44";ctx.fillRect(x(b.q1),mid-h/2,Math.max(1,x(b.q3)-x(b.q1)),h);ctx.strokeRect(x(b.q1),mid-h/2,Math.max(1,x(b.q3)-x(b.q1)),h);
      ctx.beginPath();ctx.moveTo(x(b.median),mid-h/2);ctx.lineTo(x(b.median),mid+h/2);ctx.stroke();
      ctx.fillStyle=settings.color;for(const v of b.outliers){ctx.beginPath();ctx.arc(x(v),mid,3,0,Math.PI*2);ctx.fill()}
      ctx.fillStyle=fg;ctx.fillText(settings.yLabel||tr("quartiles"),left,16);
      $("chartText").textContent=["Q1: "+b.q1,"Q2: "+b.median,"Q3: "+b.q3,tr("whiskers")+": "+b.lower+"–"+b.upper,tr("outliers")+": "+b.outliers.length].join(" · ");
    }
    ctx.fillStyle=fg;tick(min);if(max!==min)tick(max);
    ctx.fillText(settings.xLabel||channels[scope.channel].unit,left,height-5);
    if(settings.legend){ctx.fillStyle=settings.color;ctx.fillRect(right-105,7,9,9);ctx.fillStyle=fg;ctx.fillText(tr("value"),right-90,16)}
    $("chartText").textContent+=" · "+tr("unknown")+": "+dist.missing+" · "+tr("provisional")+": "+rows.filter(r=>r.day_status==="provisional").length;
    return;
  }
  const left=58,top=28,right=width-22,bottom=height-42,w=right-left,h=bottom-top,max=Math.max(1,...known.map(x=>x.value)),n=rows.length;
  const x=i=>left+w*(i+.5)/n,y=v=>bottom-h*v/max;
  const horiz=entry.renderer==="horizontal-bar";
  if(horiz){
    rows.forEach((r,i)=>{const yy=top+h*(i+.5)/n;ctx.fillStyle=fg;ctx.fillText(r.period.from.slice(8,10)+"."+r.period.from.slice(5,7),3,yy+4);if(r.value!==null){ctx.fillStyle=settings.color;ctx.fillRect(left,yy-h/n*.28,w*r.value/max,h/n*.56);ctx.fillStyle=fg;ctx.fillText(String(r.value),Math.min(right-20,left+w*r.value/max+4),yy+4)}});
  } else {
    for(let i=0;i<=4;i++){const v=max*i/4,yy=y(v);ctx.strokeStyle=line;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillStyle=fg;ctx.fillText(Number(v.toFixed(1)),4,yy+4)}
    if(entry.renderer==="bar")rows.forEach((r,i)=>{if(r.value!==null){ctx.fillStyle=settings.color;ctx.fillRect(x(i)-w/n*.28,y(r.value),w/n*.56,bottom-y(r.value))}});
    else if(["lollipop","dot"].includes(entry.renderer))rows.forEach((r,i)=>{if(r.value!==null){ctx.strokeStyle=settings.color;ctx.fillStyle=settings.color;if(entry.renderer==="lollipop"){ctx.beginPath();ctx.moveTo(x(i),bottom);ctx.lineTo(x(i),y(r.value));ctx.stroke()}ctx.beginPath();ctx.arc(x(i),y(r.value),4,0,Math.PI*2);ctx.fill()}});
    else {let part=[];const draw=()=>{if(!part.length)return;ctx.beginPath();part.forEach(([xx,yy],i)=>i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy));ctx.strokeStyle=settings.color;ctx.lineWidth=2;ctx.stroke();
      if(entry.renderer==="area"){ctx.lineTo(part.at(-1)[0],bottom);ctx.lineTo(part[0][0],bottom);ctx.closePath();ctx.fillStyle=settings.color+"44";ctx.fill()}
      for(const [xx,yy] of part){ctx.beginPath();ctx.arc(xx,yy,3,0,Math.PI*2);ctx.fillStyle=settings.color;ctx.fill()}part=[]};
      rows.forEach((r,i)=>{if(r.value===null)draw();else part.push([x(i),y(r.value)])});draw()}
    rows.forEach((r,i)=>{if(i%Math.max(1,Math.ceil(n/7))===0){ctx.fillStyle=fg;ctx.fillText(r.period.from.slice(8,10)+"."+r.period.from.slice(5,7),x(i)-16,bottom+18)}});
  }
  ctx.fillStyle=fg;ctx.fillText(settings.xLabel||tr("date"),left,height-5);ctx.fillText(settings.yLabel||channels[scope.channel].unit,left,16);
  if(settings.legend){ctx.fillStyle=settings.color;ctx.fillRect(right-105,7,9,9);ctx.fillStyle=fg;ctx.fillText(tr("value"),right-90,16)}
  $("chartText").textContent=rows.length+" "+tr("observed")+" · "+tr("dayStatus")+": "+[...new Set(rows.map(r=>r.day_status))].map(tr).join(" / ");
}
function renderRows(rows){
  const filtered=rows.filter(r=>tableRecordMatches("editor","records",[r.period.from.slice(0,16).replace("T"," "),r.dimensions.product_id,fmt(r.value),r.unit,r.source.channel_id,tr(r.day_status)]));
  const p=paginate(filtered,page,settings.pageSize,$("sort").value);page=p.index;
  const elements=p.items.map(r=>{const row=el("tr");cell(row,r.period.from.slice(0,16).replace("T"," "));cell(row,r.dimensions.product_id);cell(row,fmt(r.value),"num");cell(row,r.unit);cell(row,r.source.channel_id);cell(row,tr(r.day_status),r.day_status==="provisional"?"prelim":"");const td=el("td"),btn=el("button",tr("details"));btn.onclick=()=>{$("detail").hidden=false;$("detail").textContent=JSON.stringify(r,null,2)};const drill=el("button",tr("drill"));drill.onclick=()=>selectObservation(r);td.append(btn,drill);row.append(td);return row});
  replaceChildren("rows",elements);$("page").textContent=(page+1)+" / "+p.pages;$("prev").disabled=page===0;$("next").disabled=page>=p.pages-1;
}
function renderCompare(result=null){
 const count=$("compareCount");let guide=$("compareSourceGuide");if(!guide){guide=el("p");guide.id="compareSourceGuide";guide.style.cssText="font-size:12px;line-height:1.55;margin:6px 0";count.before(guide)}guide.textContent=lang==="en"?"POLL — periodic process observations; GUARD — session observations; SESS-COUNT — session counts; SESS-FLEX — license units. Synthetic sources only.":"POLL — периодический опрос процессов; GUARD — наблюдения сеансов; SESS-COUNT — количество сеансов; SESS-FLEX — лицензионные единицы. Источники синтетические.";
 $("leftHead").textContent=filters().channel;$("rightHead").textContent=$("other").value;
 if(!result){count.textContent="…";return}
 count.textContent=tr("shown")+" "+result.items.length+" / "+result.count;
 replaceChildren("comparisonRows",result.items.map(x=>{const r=el("tr");x.values.forEach((v,i)=>cell(r,v,i===4?"num":i===5&&x.provisional?"prelim":""));return r}));
}

let catalogPreview=null;
const technicalNotice=()=>lang==="en"?"Technical test vectors only — no CAD, license, geographic boundary or market evidence.":"Технические тестовые данные — не наблюдения САПР, не лицензии, не реальные границы или финансовые данные.";
function catalogStatus(x){return x.status==="technical-renderer"?(lang==="en"?"Technical renderer":"Технический рендерер"):tr(x.status==="fixture-renderer"?"available":"unsupported")}
function drawCatalogPreview(){
 if(!catalogPreview)return;
 const {entry,candidate,scope,profile}=catalogPreview;
 const targets={chart:$("catalogPreviewCanvas"),matrix:$("catalogPreviewMatrix"),chartMeta:$("catalogPreviewMeta"),chartText:$("catalogPreviewText")};
 try{
  if(entry.status==="technical-renderer"){
   const canvas=targets.chart,w=Math.max(280,canvas.clientWidth),h=candidate.chartHeight,ratio=window.devicePixelRatio||1;canvas.hidden=false;targets.matrix.hidden=true;targets.matrix.replaceChildren();canvas.style.height=h+"px";canvas.width=w*ratio;canvas.height=h*ratio;
   const ctx=canvas.getContext("2d");ctx.scale(ratio,ratio);drawSpecial(ctx,prepareSpecial(entry.renderer,scope.rows,{threshold:profile.threshold,reversalBoxes:profile.reversalBoxes}),w,h,candidate);
   targets.chartMeta.textContent=technicalNotice();targets.chartText.textContent=(profile.annotation?profile.annotation+" · ":"")+entry.label+" · "+scope.rows.length+" · "+(lang==="en"?"Explicit typed test input; approximate geometry / projection where applicable":"Явные тестовые поля; геометрические схемы / проекции приближённые");
  }else renderChart(scope.rows,candidate,scope.f,targets);
  const details=$("catalogPreviewValues");details.hidden=!$("catalogPreviewShowValues").checked;details.replaceChildren();
  if(!details.hidden){const rows=entry.status==="technical-renderer"?scope.rows:scope.rows.map(r=>({date:r.period.from.slice(0,10),product:r.dimensions.product_id,value:r.value,unit:r.unit,status:r.day_status}));const t=el("table"),head=el("tr"),keys=Object.keys(rows[0]||{});keys.forEach(k=>head.append(el("th",k)));const th=el("thead");th.append(head);t.append(th);const body=el("tbody");for(const row of rows){const tr=el("tr");keys.forEach(k=>cell(tr,row[k]===null?"—":typeof row[k]==="object"?JSON.stringify(row[k]):String(row[k])));body.append(tr)}t.append(body);details.append(t)}
 return true;
 }catch(e){targets.chartText.textContent=e.message;return false;}
}
function previewCatalog(entry){
 try{
  const technical=entry.status==="technical-renderer";if(!technical&&entry.status!=="fixture-renderer")throw Error("Renderer not implemented");
  const {candidate,profile}=readCatalogStyle(entry,catalog,settings.theme);
  const scope=technical?{rows:technicalFixture(entry.renderer)}:chooseCatalogScope(editorData,entry,candidate);catalogPreview={entry,candidate,scope,profile};
  $("catalogPreview").hidden=false;$("catalogPreviewTitle").textContent=entry.id+" · "+entry.label;
  $("catalogPreviewDesigner").hidden=technical;$("catalogPreviewTechnical").hidden=!technical;$("catalogPreviewLegendLabel").hidden=technical;$("catalogPreviewRotationLabel").hidden=!["bar3d","scatter3d","surface3d"].includes(entry.renderer);
  syncCatalogStyleControls();
  drawCatalogPreview();if($("catalogPreview").classList.contains("form-layout-hidden"))throw Error(lang==="en"?"Preview hidden in form layout settings":"Предпросмотр скрыт в настройках расположения формы");$("catalogPreview").scrollIntoView({block:"start"});
 }catch(e){error(e)}
}
function syncCatalogStyleControls(){
 const {entry,profile:p}=catalogPreview;
 for(const [id,k] of [["Color","color"],["Height","chartHeight"],["Font","fontSize"],["X","xLabel"],["Y","yLabel"],["Target","bulletTarget"],["Rotation","rotation"],["Elevation","elevation"],["Threshold","threshold"],["ReversalBoxes","reversalBoxes"],["VerticalScale","verticalScale"],["Perspective","perspective"],["MarkerSize","markerSize"],["Bins","bins"],["Bandwidth","densityBandwidth"],["CUSUM","cusumTarget"],["Annotation","annotation"]])$("catalogPreview"+id).value=p[k]??"";
 for(const [id,k] of [["Legend","legend"],["ShowValues","showValues"],["Axes","showAxes"],["Grid","showGrid"]])$("catalogPreview"+id).checked=p[k];
 $("catalogPreviewTargetLabel").hidden=entry.renderer!=="bullet-share";
 $("catalogPreviewElevationLabel").hidden=!["bar3d","scatter3d","surface3d"].includes(entry.renderer);
 $("catalogPreviewThresholdLabel").hidden=!["kagi","pointfigure"].includes(entry.renderer);$("catalogPreviewReversalBoxesLabel").hidden=entry.renderer!=="pointfigure";$("catalogPreviewVerticalScaleLabel").hidden=!["bar3d","scatter3d","surface3d"].includes(entry.renderer);$("catalogPreviewPerspectiveLabel").hidden=!["bar3d","scatter3d","surface3d"].includes(entry.renderer);$("catalogPreviewMarkerSizeLabel").hidden=entry.renderer!=="scatter3d";
 $("catalogPreviewBinsLabel").hidden=!["histogram","density","histogram-density"].includes(entry.renderer);
 $("catalogPreviewBandwidthLabel").hidden=entry.renderer!=="density";
 $("catalogPreviewCUSUMLabel").hidden=entry.id!=="c119";
 $("catalogPreviewStyleStatus").textContent="";
}
function updateCatalogPreview(){
 if(!catalogPreview)return false;
 try{
  const p={...catalogPreview.profile,color:$("catalogPreviewColor").value,chartHeight:Number($("catalogPreviewHeight").value),fontSize:Number($("catalogPreviewFont").value),xLabel:$("catalogPreviewX").value,yLabel:$("catalogPreviewY").value,legend:$("catalogPreviewLegend").checked,bulletTarget:optionalNumber("catalogPreviewTarget"),rotation:Number($("catalogPreviewRotation").value),elevation:Number($("catalogPreviewElevation").value),threshold:Number($("catalogPreviewThreshold").value),reversalBoxes:Number($("catalogPreviewReversalBoxes").value),verticalScale:Number($("catalogPreviewVerticalScale").value),perspective:Number($("catalogPreviewPerspective").value),markerSize:Number($("catalogPreviewMarkerSize").value),bins:Number($("catalogPreviewBins").value),densityBandwidth:optionalNumber("catalogPreviewBandwidth"),cusumTarget:optionalNumber("catalogPreviewCUSUM"),annotation:$("catalogPreviewAnnotation").value,showAxes:$("catalogPreviewAxes").checked,showGrid:$("catalogPreviewGrid").checked,showValues:$("catalogPreviewShowValues").checked};
  const valid=catalogStyle(catalogPreview.entry,p,catalog,settings.theme);Object.assign(catalogPreview,valid);return drawCatalogPreview();
 }catch(e){error(e);return false}
}
function persistCatalogStyle(reset=false){
 if(!catalogPreview)return;
 try{if(!reset&&!updateCatalogPreview())return;const {entry,profile}=catalogPreview;Object.assign(catalogPreview,reset?resetCatalogStyle(entry,catalog,settings.theme):saveCatalogStyle(entry,profile,catalog,settings.theme));syncCatalogStyleControls();drawCatalogPreview();$("catalogPreviewStyleStatus").textContent=lang==="en"?"Local type profile saved":"Локальный профиль типа сохранён"}catch(e){error(e)}
}
function openPreviewInDesigner(){if(!catalogPreview||catalogPreview.entry.status!=="fixture-renderer")return;const {scope,candidate}=catalogPreview;showView("editor",()=>{applyFilters(scope.f);settings=candidate;previewing=true;syncControls();render()})}
function renderCatalog(){
  const q=$("search").value.toLowerCase();
  $("catalogCount").textContent=catalog.length+" · "+catalog.filter(x=>x.status==="fixture-renderer").length+" "+tr("available")+" · "+catalog.filter(x=>x.status==="technical-renderer").length+" "+(lang==="en"?"technical":"технических")+" · 0 "+(lang==="en"?"accepted":"принято");
  replaceChildren("catalogRows",catalog.filter(x=>(x.id+" "+x.label).toLowerCase().includes(q)&&tableRecordMatches("catalog","catalog",[x.id,x.label,catalogStatus(x),x.required_fields.join(", ")||"—",x.acceptance])).map(x=>{const r=el("tr");cell(r,x.id);const type=el("td"),icon=el("span",undefined,"catalog-thumbnail"),svg=catalogThumbnail(x.id);if(svg){icon.innerHTML=svg;icon.setAttribute("aria-hidden","true");type.append(icon)}type.append(document.createTextNode(x.label));r.append(type);cell(r,catalogStatus(x));cell(r,x.required_fields.join(", ")||"—");cell(r,x.acceptance);const td=el("td");if(["fixture-renderer","technical-renderer"].includes(x.status)){const b=el("button",lang==="en"?"Preview":"Просмотр");b.type="button";b.title=lang==="en"?"Render actual implemented fixture chart":"Просмотреть график в каталоге на демонстрационных данных";b.onclick=()=>previewCatalog(x);td.append(b)}else{td.append(el("span",lang==="en"?"Not implemented":"Не реализовано"))}r.append(td);return r}));
}
let settingsTarget="general",configHome=null,configWasHidden=false,stopVoice=null;
function restoreEditorConfig(){
  if(configHome){configHome.append($("config"));$("config").hidden=configWasHidden;configHome=null}
}
function mirrorControl(id,caption){
  const original=$(id),copy=original.cloneNode(true);copy.removeAttribute("id");
  if(dimensionIds.includes(id)){const wrapper=el("div",undefined,"dimension-control");wrapper.append(el("span",caption),copy);selectDimension(copy,selectedDimension(original));attachDimensionPicker(copy,caption,lang,()=>{selectDimension(original,selectedDimension(copy));original.dispatchEvent(new Event("change"))});return wrapper}
  copy.value=original.value;
  copy.onchange=()=>{original.value=copy.value;original.dispatchEvent(new Event(id==="search"?"input":"change"));};
  const l=el("label",caption);l.append(copy);return l;
}
let widgetSettingsTarget=null,connectionMap=null,connectionMapLanguage=null;
function renderConnectionSettings(){
 const host=$("connectionMapping");
 if(connectionMapLanguage!==lang){
   const draft=connectionMap?.draft();
   host.replaceChildren();
   connectionMap=renderPilotMapping(host,lang,()=>void auditAction("settings_change"),draft);
   connectionMapLanguage=lang;
 }
}
function sourceModeNotice(){
 const test=["programs","users","computers"].includes(view)&&$("enterpriseMode").value==="test_database";
 const label=test?tr("dbTestMode"):tr("fixture");
 $("reportSourceNotice").textContent=test?label:(lang==="en"?"synthetic data":"синтетические данные");$("sidebarSourceNotice").textContent=label;
}

function renderSettings(){
  if(!$("settingsDialog").open)return;
  const host=$("settingsBody"),section=$("settingsNav"),options=["general","connections","filtersTitle",...reportViews,"sources","utilities","utilityAnalytics","utilitySources","agent","catalog","editor","compare"];
  restoreEditorConfig();if(section.dataset.language!==lang||section.children.length!==options.length){section.dataset.language=lang;section.replaceChildren(...options.map(v=>{const b=el("button",tr(v));b.type="button";b.dataset.section=v;b.title=tr(v);b.classList.toggle("active",v===settingsTarget);b.setAttribute("aria-current",v===settingsTarget?"page":"false");b.onclick=()=>{widgetSettingsTarget=null;settingsTarget=v;clearError();renderSettings();installButtonTips(document,lang)};return b}))}for(const b of section.children){const active=b.dataset.section===settingsTarget;b.classList.toggle("active",active);b.setAttribute("aria-current",active?"page":"false")} $("settingsSectionTitle").textContent=tr(settingsTarget);
  host.replaceChildren();
  $("connectionSettings").hidden=settingsTarget!=="connections";
  if(settingsTarget==="connections"){renderConnectionSettings();return}
  if(reportViews.has(settingsTarget)){
    const target=settingsTarget;
    if(target==="analytics"){const box=el("section",undefined,"panel"),inputs={};box.append(el("h3",lang==="ru"?"Категории компьютеров":"Computer categories"));for(const [key,values] of Object.entries(readDevicePatterns())){const label=el("label",key),input=el("input");input.value=values.join(", ");input.setAttribute("aria-label",key);inputs[key]=input;label.append(input);box.append(label)}box.append(el("p",lang==="ru"?"Подстроки через запятую, без учёта регистра. Приоритет P&ID → SPI → CAD.":"Comma-separated substrings, case-insensitive. Priority P&ID → SPI → CAD."));const save=el("button",lang==="ru"?"Сохранить правила":"Save rules"),reset=el("button",lang==="ru"?"По умолчанию":"Defaults");save.onclick=()=>{try{saveDevicePatterns(Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.split(",").map(x=>x.trim()).filter(Boolean)])));render(false)}catch(e){error(e)}};reset.onclick=()=>{for(const [k,v] of Object.entries(defaultDevicePatterns()))inputs[k].value=v.join(", ")};box.append(save,reset);host.append(box)}
    host.append(reportConfigPanel(target,lang,reportConfig.pages[target],next=>{
      try{setReportDraft(updateReportPage(reportConfig,target,next))}catch(e){error(e)}
    },reportSession(),true,target==="programs"?widgetSettingsTarget:null));return
  }
  if(settingsTarget==="editor"){
    if(view!=="editor"){showView("editor");return}
    const c=$("config");configHome=c.parentNode;configWasHidden=c.hidden;c.hidden=false;host.append(c);
    const wrap=el("div",undefined,"settings-controls");wrap.append(mirrorControl("sort",tr("sort")),mirrorControl("pageSize",tr("pageSize")));host.append(wrap);renderUtilityLayoutSettings(host,"editor",lang,()=>applyFormLayout($("editor"),"editor"));return
  }
  const wrap=el("div",undefined,"settings-controls");
  if(settingsTarget==="general"){
    const a=el("section",undefined,"panel"),status=el("p"),check=el("button",lang==="ru"?"Проверить журнал":"Check audit journal");
    a.append(el("h3",lang==="ru"?"Информационная безопасность и журнал":"Information security and audit"),el("p",lang==="ru"?"Локальный журнал действий и запросов не содержит значений фильтров, паролей или текста голосовых команд. Личность пользователя не подтверждена. Настройка хранения выполняется оператором при запуске.":"Local action and request log excludes filter values, credentials and voice text. User identity is not verified. Storage is configured by the operator at launch."),status,check);
    status.setAttribute("role","status");
    const refresh=async()=>{const r=await auditStatus();status.textContent=r?.enabled&&r.healthy?(lang==="ru"?"Журнал доступен; записано за запуск: ":"Journal available; records this run: ")+String(r.events_written_this_run??0):(lang==="ru"?"Журнал недоступен или не настроен. Обратитесь к оператору.":"Journal unavailable or not configured. Contact the operator.")};check.onclick=refresh;host.append(a);void refresh();

    wrap.append(mirrorControl("lang",tr("language")),mirrorControl("theme",tr("theme")),mirrorControl("pageSize",tr("pageSize")));
    host.append(wrap,el("p",lang==="ru"?"Тема и число строк вступают в силу сразу; для сохранения общего профиля используйте Сохранить в разделе конструктора. Подключения к БД настраиваются в отдельном разделе. Промышленная авторизация пока недоступна.":"Theme and row count apply immediately; use Save in the designer to persist the shared profile. Database connections have their own section. Production authorization is not available."));
  }else if(settingsTarget==="filtersTitle"){const visibility=el("section",undefined,"panel dimension-visibility"),mode=el("select"),controls=el("div",undefined,"dimension-visibility");
    const L=(ru,en)=>lang==="ru"?ru:en;
    const period=el("select"),periodLabel=el("label",L("Период по умолчанию при запуске","Default startup period"));period.append(new Option(L("30 дней","30 days"),"30"),new Option(L("7 дней (при медленной работе)","7 days (for slower systems)"),"7"));period.value=String(defaultPeriodDays());period.onchange=()=>{try{localStorage.setItem("dashspec.defaultPeriodDays",period.value)}catch(e){error(e)}};periodLabel.append(period);host.append(periodLabel);mode.append(new Option(L("Все страницы","All pages"),"global"),new Option(L("Текущая страница","Current page"),"page"));mode.setAttribute("aria-label",L("Область настройки видимости","Visibility scope"));
    function drawVisibility(){controls.replaceChildren();const prefs=visibilityStorage(),pagePrefs=prefs.pages?.[view]??{},effective=mode.value==="page"?{...prefs,...pagePrefs}:prefs;
      for(const id of dimensionIds){const label=el("label"),check=el("input");check.type="checkbox";check.checked=effective[id]!==false;check.onchange=()=>{try{const next=visibilityStorage();if(mode.value==="page"){next.pages={...next.pages,[view]:{...next.pages?.[view],[id]:check.checked}}}else next[id]=check.checked;localStorage.setItem("dashspec.dimensionVisibility",JSON.stringify(next));applyDimensionVisibility();refreshDimensionPickers();drillStack=[];page=0;render(false)}catch(e){error(e)}};label.append(check,el("span",tr(id)));controls.append(label)}
    }
    const inherit=el("button",L("Сбросить настройки страницы","Reset page overrides"));inherit.onclick=()=>{try{const prefs=visibilityStorage();if(prefs.pages){delete prefs.pages[view];localStorage.setItem("dashspec.dimensionVisibility",JSON.stringify(prefs))}applyDimensionVisibility();drillStack=[];render(false);drawVisibility()}catch(e){error(e)}};
    mode.onchange=drawVisibility;visibility.append(el("h3",L("Отображение фильтров","Filter visibility")),mode,controls,inherit);drawVisibility();host.append(visibility,el("p",L("Поиск: * — любое число символов, ? — один символ, [A-Z] — диапазон, ; или | — альтернативы. Выберите несколько значений и нажмите «Применить».","Search: * — any characters, ? — one character, [A-Z] — range, ; or | — alternatives. Select multiple values and press Apply.")));filterPresetControls(host);
    for(const id of ["from","to","product","channel","user","device"])wrap.append(mirrorControl(id,tr(id)));
    host.append(wrap);const groupBox=el("section",undefined,"panel"),groupInput=el("input"),groupSave=el("button",lang==="ru"?"Сохранить фильтры":"Save filters"),groupReset=el("button",lang==="ru"?"По умолчанию":"Defaults");groupInput.value=readComputerFilters().join(", ");groupInput.setAttribute("aria-label",lang==="ru"?"Подстроки имён компьютеров":"Computer name substrings");groupBox.append(el("h3",lang==="ru"?"Компьютер — фильтры по части имени":"Computer — name substring filters"),el("p",lang==="ru"?"Введите подстроки через запятую. Регистр не учитывается.":"Enter comma-separated substrings; case insensitive."),groupInput,groupSave,groupReset);groupSave.onclick=()=>{try{saveComputerFilters(groupInput.value.split(",").map(v=>v.trim()).filter(Boolean));const names=[...$("device").options].map(o=>o.value).filter(v=>v&&!v.startsWith("@contains:"));selectOptions("device",names);drillStack=[];page=0;render();renderSettings()}catch(e){error(e)}};groupReset.onclick=()=>{groupInput.value=defaultComputerFilters().join(", ");groupSave.click()};host.append(groupBox);const reset=el("button",tr("reset"));reset.onclick=()=>$("resetFilters").click();host.append(reset)
  }else if(settingsTarget==="agent"){if(view!=="agent"){showView("agent");return}renderAgentProposal(host,sourceData,lang);renderUtilityLayoutSettings(host,"agent",lang,()=>applyFormLayout($("agent"),"agent"))}else if(["sources","utilities","utilityAnalytics","utilitySources"].includes(settingsTarget)){const target=settingsTarget,refresh=()=>{if(view===target)render(false)};if(target!=="utilityAnalytics")renderSourcePreferences(host,target,lang,refresh);renderUtilityLayoutSettings(host,target,lang,refresh);}
  else if(settingsTarget==="compare"){wrap.append(mirrorControl("other",tr("reference")));host.append(wrap,el("p",tr("comparisonNote")));renderUtilityLayoutSettings(host,"compare",lang,()=>applyFormLayout($("compare"),"compare"))}
  else if(settingsTarget==="catalog"){wrap.append(mirrorControl("search",tr("search")));host.append(wrap);renderUtilityLayoutSettings(host,"catalog",lang,()=>applyFormLayout($("catalog"),"catalog"))}
}
function chartFilter(anchor){
 const key=view==="users"?"user":view==="computers"?"device":"product",picker=dimensionPickers.get(key);
 if(!picker||dimensionVisibility()[key]===false){error(Error(lang==="ru"?"Включите фильтр в настройках":"Enable this filter in settings"));return}
 picker.box.open=true;picker.box.scrollIntoView({block:"nearest"});
}

function openDialog(id,widget=null){
 if(id==="settingsDialog")void auditAction("settings_open");if(id==="helpDialog")void auditAction("help_open");
  for(const other of ["settingsDialog","helpDialog","voiceDialog"])if(other!==id&&$(other).open){if(other==="voiceDialog")stopVoice?.();if(other==="settingsDialog")restoreEditorConfig();$(other).close()}
  if(!$(id).open)$(id).showModal();
  if(id==="settingsDialog"){widgetSettingsTarget=widget;settingsTarget=view==="overview"?"general":view;renderSettings();}
  if(id==="helpDialog")renderHelp();
  if(id==="voiceDialog"){stopVoice?.();stopVoice=voicePanel($("voiceBody"),lang,executeVoice)}
  installButtonTips(document,lang);
}
function executeVoice(command){
 void auditAction("voice_command");
  stopVoice?.();$("voiceDialog").close();
  if(reportViews.has(command)||["editor","compare","catalog","sources","utilities","utilityAnalytics","utilitySources","agent"].includes(command))showView(command);
  else if(command==="reset")$("resetFilters").click();
  else if(command==="back")$("drillBack").click();
  else if(command==="help")openDialog("helpDialog");
  else if(command==="settings")openDialog("settingsDialog");
  else if(["today","week","month","quarter","year"].includes(command)){
    const to=new Date($("to").value+"T00:00:00Z"),range=command==="quarter"?calendarMonthRange(to,3):command==="year"?calendarMonthRange(to,12):recentDaysRange(to,{today:1,week:7,month:30}[command]);
    applyFilters({...filters(),...range});render();
  }
  else if(["clearProduct","clearUser","clearDevice"].includes(command)){applyFilters({...filters(),[{clearProduct:"product",clearUser:"user",clearDevice:"device"}[command]]:""});render()}
  else if(["poll","guard","sessionCount","sessionFlex"].includes(command)){
    const channel={poll:"POLL",guard:"GUARD",sessionCount:"SESS-COUNT",sessionFlex:"SESS-FLEX"}[command];
    if(!$("channel").disabled&&[...$("channel").options].some(o=>o.value===channel)){applyFilters({...filters(),channel});render()}
  }
  else if(command==="refresh")render();
  else if(command==="forecast"){if(view!=="programs")showView("programs");else $("licenseForecast")?.scrollIntoView({block:"start"})}
  else if(command==="top"||command==="bottom"){const target=document.querySelector("main");target?.scrollTo({top:command==="top"?0:target.scrollHeight});window.scrollTo({top:command==="top"?0:document.documentElement.scrollHeight})}
  else if(["previousPage","nextPage","exportCsv"].includes(command)){const b=$({previousPage:"prev",nextPage:"next",exportCsv:"csv"}[command]);if(b?.getClientRects().length&&!b.disabled)b.click()}
  else if(command==="fullscreen")document.querySelector(".report-panel:not([hidden]) .chart-fullscreen")?.click();
  else if(command==="closeFullscreen")document.querySelector(".chart-expanded .chart-fullscreen")?.click();
  else if(["dark","light","contrast"].includes(command)){$("theme").value=command==="contrast"?"high-contrast":command;$("theme").dispatchEvent(new Event("change"))}
  else if(["ru","en"].includes(command)){$("lang").value=command;$("lang").dispatchEvent(new Event("change"))}
}
function setupDialogs(){
  document.addEventListener("change",e=>{const t=e.target;if(t?.closest?.("#settingsDialog"))void auditAction("settings_change");else if(t?.closest?.(".filters"))void auditAction("filter_change")},true);
  document.addEventListener("click",e=>{const t=e.target?.closest?.("button");if(t&&["csv","exportConfig","helpExport"].includes(t.id))void auditAction("export_request")},true);
  $("openSettings").onclick=()=>openDialog("settingsDialog");$("openHelp").onclick=()=>openDialog("helpDialog");$("openVoice").onclick=()=>openDialog("voiceDialog");
  $("helpSearch").oninput=renderHelp;
  document.addEventListener("dashspec-help-topic",e=>{helpTopicRequested=e.detail;helpMode="contents";$("helpSearch").value="";openDialog("helpDialog")});
  document.addEventListener("keydown",e=>{if(e.key!=="F1"||e.repeat)return;e.preventDefault();helpContextRequested=true;helpMode="contents";$("helpSearch").value="";openDialog("helpDialog")});
  document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).close());
  $("voiceDialog").addEventListener("close",()=>{stopVoice?.();stopVoice=null});
  $("settingsDialog").addEventListener("close",restoreEditorConfig);
  window.addEventListener("pagehide",()=>stopVoice?.());
}
let activity,reportPreparation,sourcePreparation,pendingView=null;
const work=()=>activity??=createActivityStatus({status:$("updateRate"),progress:$("workProgress"),language:()=>lang});
let utilityActivity=null;
document.addEventListener("dashspec-utility-work",e=>{
 if(pendingView!==null||!["utilities","utilityAnalytics","utilitySources"].includes(view)||e.target!==$(view))return;
 const labels=e.detail.labels;
 if(labels.length){const label=(lang==="ru"?"Фоновый расчёт: ":"Background calculation: ")+labels.join(" · ");if(!utilityActivity?.isCurrent())utilityActivity=work().begin(label);else utilityActivity.update(label)}
 else if(utilityActivity?.isCurrent()){utilityActivity.finish(lang==="ru"?"Фоновые задачи утилит завершены":"Utility background tasks ended");utilityActivity=null}
});

const phaseLabels={
 "report-process":["Подготовка событий ПО","Preparing software events"],"report-licenses":["Подготовка лицензионных наблюдений","Preparing license observations"],validate:["Проверка исходных данных","Validating data"],index:["Индексация записей","Indexing observations"],"sort-index":["Сортировка индекса по дням","Sorting daily index"],
 "source-process":["Подготовка журнала процессов","Preparing process log"],"source-utilities":["Подготовка журнала утилит","Preparing utility log"],"source-licenses":["Подготовка справочных лицензий","Preparing license samples"],"source-freeze":["Фиксация исходных данных","Freezing source evidence"],"source-index":["Индексация журналов","Indexing logs"],
 "worker-fixture":["Подготовка данных в фоновом потоке","Preparing data in worker"],filter:["Отбор по периоду и фильтрам","Selecting period and filters"],aggregate:["Расчёт KPI и группировок","Calculating KPI and groups"],sessions:["Расчёт сеансов Gantt","Calculating Gantt sessions"],matrices:["Тепловые карты и рейтинги","Heatmaps and rankings"],cache:["Загрузка из кэша","Loading cached report"],"compare-pairs":["Сопоставление источников","Matching sources"],"compare-filter":["Фильтрация результатов сравнения","Filtering comparison results"]
};
const phaseLabel=phase=>phaseLabels[phase]?.[lang==="en"?1:0]??(lang==="ru"?"Расчёт":"Computing");
const needsSources=v=>["analytics","sources","utilities","utilityAnalytics","utilitySources","agent"].includes(v);
function preparationProgress(kind,{phase}){if(pendingView&&pendingView!=="overview"&&pendingView!=="editor"&&((kind==="report"&&!reportData)||(kind==="source"&&needsSources(pendingView))))navigationActivity?.update(phaseLabel(phase))}
async function prepareView(v){
 if(v==="overview"||v==="editor")return;
 if(!reportData){reportPreparation??=createReportFixtureAsync({onProgress:p=>preparationProgress("report",p)}).then(raw=>indexFixtureDataAsync(raw,{onProgress:p=>preparationProgress("report",p)})).then(value=>reportData=value).finally(()=>reportPreparation=null);await reportPreparation}
 if(needsSources(v)&&!sourceData){sourcePreparation??=createSourceFixtureAsync({onProgress:p=>preparationProgress("source",p)}).then(value=>sourceData=value).finally(()=>sourcePreparation=null);await sourcePreparation}
}
function cancelOverviewWork(){if(overviewStatusTimer){clearInterval(overviewStatusTimer);overviewStatusTimer=null}if(overviewWorker&&!overviewSummary){overviewWorker.terminate();overviewWorker=null;overviewKey="";overviewRequest++}}
let overviewSummary=null,overviewWorker=null,overviewFailure=false,overviewKey="",overviewRequest=0,overviewStatusTimer=null,overviewStatusStarted=0;
function overviewActivity(active,finished=false){
 const status=$("updateRate");if(!status||view!=="overview")return;
 if(overviewStatusTimer){clearInterval(overviewStatusTimer);overviewStatusTimer=null}
 if(!active){$("workProgress").hidden=true;status.removeAttribute("aria-busy");if(finished){const elapsed=((performance.now()-overviewStatusStarted)/1000).toFixed(1);status.textContent=(lang==="ru"?"Подготовка аналитики завершена · ":"Analytics preparation complete · ")+elapsed+(lang==="ru"?" с":" s")}return}
 overviewStatusStarted=performance.now();status.setAttribute("aria-busy","true");$("workProgress").hidden=false;$("workProgress").removeAttribute("value");
 const label=lang==="ru"?"Подготовка сводных показателей и рейтингов":"Preparing summary metrics and rankings";
 const frames=["◌","◔","◑","◕"];
 const paint=()=>{if(view!=="overview"||pendingView!==null)return;status.setAttribute("aria-busy","true");$("workProgress").hidden=false;$("workProgress").removeAttribute("value");const elapsed=((performance.now()-overviewStatusStarted)/1000).toFixed(1);status.textContent=frames[Math.floor((performance.now()-overviewStatusStarted)/180)%frames.length]+" "+label+" · "+elapsed+(lang==="ru"?" с":" s")};
 paint();overviewStatusTimer=setInterval(paint,180);
}
function renderStartupOverview(){
 const host=$("reports"),en=lang==="en",L=(ru,eng)=>en?eng:ru;const scope=filters(),key=JSON.stringify(scope),changed=key!==overviewKey;if(changed){overviewKey=key;overviewSummary=null;overviewFailure=false}host.replaceChildren();
 const note=document.createElement("p");note.textContent=L("Итоги и записи — вся история · активность, рейтинги и пики — выбранные фильтры · POLL и вызовы утилит раздельно","Totals and records — all history · activity, ranks and peaks — selected filters · POLL and utility calls separately");host.append(note);
 if(overviewSummary){const status=document.createElement("p");status.className="overview-evidence";status.textContent=L("Записей в выбранном периоде: ПО / утилиты — ","Records in selected scope: software / utilities — ")+overviewSummary.selected.join(" / ")+L(" · Предварительных: "," · Provisional: ")+overviewSummary.provisional.join(" / ");host.append(status)}
 const grid=document.createElement("div");grid.className="startup-overview";host.append(grid);
 const labels=[L("Программ в каталоге","Software in catalog"),L("Пользователей за всю историю","Historical users"),L("Компьютеров за всю историю","Historical computers"),L("Утилит за всю историю","Historical utilities"),L("Активных программ","Active software"),L("Активных пользователей","Active users"),L("Активных компьютеров","Active computers"),L("Активных утилит","Active utilities"),L("Топ-5 программ, ч","Top 5 software, h"),L("Топ-5 пользователей, ч","Top 5 users, h"),L("Топ-5 компьютеров, часы активности без наложений","Top 5 computers, non-overlapping active hours"),L("Топ-5 утилит, вызовы","Top 5 utilities, calls"),L("Пик присутствий ПО","Peak software presences"),L("Пик пользователей","Peak users"),L("Пик компьютеров","Peak computers"),L("Максимум вызовов утилит за день","Peak daily utility calls"),L("Записей по программам","Software records"),L("Записей по утилитам","Utility records"),L("Типов диаграмм в каталоге","Chart types in catalog"),L("Таблиц SQL Server","SQL Server tables")];
 labels.forEach((label,i)=>{const tile=document.createElement("button");tile.className="panel startup-tile";const h=document.createElement("h3");h.textContent=label;tile.append(h);const v=overviewSummary;if(i>=8&&i<12&&v){const list=document.createElement("ol");for(const [name,n] of v.top[i-8]){const li=document.createElement("li");li.textContent=name+" — "+n.toLocaleString(lang,{maximumFractionDigits:1});list.append(li)}tile.append(list)}else{const strong=document.createElement("strong");strong.textContent=v?fmt(i<4?v.totals[i]:i<8?v.active[i-4]:i<16?v.peaks[i-12]:i<18?v.records[i-16]:i===18?119:L("Не подключено","Not connected")):overviewFailure?L("Недоступно","Unavailable"):"…";tile.append(strong)}tile.onclick=()=>{if(i<16)showView(["programs","users","computers","utilities"][i%4]);else if(i===16)showView("sources");else if(i===17)showView("utilitySources");else if(i===18)showView("catalog")};grid.append(tile)});
 mountQueryConsole(host,lang);
 mountPerformanceMonitor(host,lang);
 if(!overviewWorker&&!overviewFailure){try{overviewWorker=new Worker(new URL("./overview-worker.mjs",import.meta.url),{type:"module"});overviewWorker.onmessage=e=>{if(e.data.requestId!==overviewRequest||view!=="overview")return;overviewActivity(false);if(e.data.error){overviewFailure=true;overviewSummary=null;$("updateRate").textContent=lang==="ru"?"Не удалось подготовить сводную аналитику":"Unable to prepare analytics summary";if(view==="overview")renderStartupOverview();return}overviewSummary=e.data;overviewOptions=e.data.options;if(view==="overview"){for(const [i,id] of ["product","user","device"].entries())selectOptions(id,overviewOptions[i]);}if(view==="overview"){const elapsed=e.data.elapsedMs;if(elapsed>0){const rate=Math.round(e.data.records.reduce((a,b)=>a+b,0)*1000/elapsed).toLocaleString(lang);$("updateRate").textContent=(lang==="ru"?"Подготовка завершена · ":"Preparation complete · ")+((elapsed/1000).toFixed(1))+(lang==="ru"?" с · ":" s · ")+rate+(lang==="ru"?" зап./с":" rows/s")}renderStartupOverview()}};overviewWorker.onerror=()=>{overviewActivity(false);overviewWorker.terminate();overviewWorker=null;overviewFailure=true;$("updateRate").textContent=lang==="ru"?"Ошибка фоновой подготовки аналитики":"Background analytics preparation failed";if(view==="overview")renderStartupOverview()}}catch{overviewActivity(false);overviewFailure=true;renderStartupOverview();return}}
 if(changed&&overviewWorker){const requestId=++overviewRequest;overviewActivity(true);overviewWorker.postMessage({...scope,requestId})}else if(overviewSummary&&!overviewStatusTimer){$("updateRate").textContent=lang==="ru"?"Сводка готова · из кэша":"Summary ready · cached"}
}
let analyticsPool=null,analyticsGeneration=0,analyticsPending=false;
function cancelAnalytics(){analyticsGeneration++;if(analyticsPending){analyticsPool?.cancel();analyticsPending=false}}
function backgroundPanel(host,kind){
 const box=el("section",undefined,"work-panel"),label=el("p",lang==="ru"?"Фоновый расчёт: "+tr(kind):"Background calculation: "+tr(kind)),bar=el("progress"),detail=el("p",lang==="ru"?"Подготовка задачи":"Preparing task");
 label.setAttribute("role","status");bar.setAttribute("aria-label",label.textContent);box.append(label,bar,detail);host.replaceChildren(box);
 return {update(p){label.textContent=phaseLabel(p.phase);if(p.total>0){bar.max=p.total;bar.value=p.processed??0;detail.textContent=(p.processed??0).toLocaleString(lang)+" / "+p.total.toLocaleString(lang)}else{bar.removeAttribute("value");detail.textContent=lang==="ru"?"Выполняется…":"Running…"}},element:box,error(message,retry){box.replaceChildren(el("p",message));if(retry){const b=el("button",lang==="ru"?"Рассчитать локально":"Calculate locally");b.onclick=retry;box.append(b)}}}
}
function render(refreshSettings=true){
 if(pendingView!==null)return;
 sourceModeNotice();applyDimensionVisibility();refreshDimensionPickers();cancelNativeReport();cancelAnalytics();
 const generation=analyticsGeneration,renderStarted=performance.now(),requestedView=view;
 work().cancel();const task=view==="overview"?null:work().begin((lang==="ru"?"Подготовка раздела: ":"Preparing section: ")+tr(view));
 clearError();refreshDrill();$("annotationText").textContent=settings.annotation?tr("annotation")+": "+settings.annotation:"";document.documentElement.dataset.theme=settings.theme;document.documentElement.style.fontSize=settings.fontSize+"px";
 $("version").textContent=tr(previewing?"draft":"saved")+" "+history.at(-1).version;$("detail").hidden=true;
 let pending=false,failed=false;
 const afterDraw=()=>{if(generation!==analyticsGeneration||view!==requestedView)return;const root=reportViews.has(view)?$("reports"):$(view);installTableFilters(root,lang,view,["editor","compare","catalog"].includes(view)?()=>{page=0;render()}:null);installButtonTips(root,lang);if($("settingsDialog").open)installButtonTips($("settingsDialog"),lang)};
 try{if(view==="overview"){renderStartupOverview()}
 else if(reportViews.has(view)||view==="compare"){
  const scope=filters(),host=$("reports"),status=$("updateRate"),comparison=view==="compare";
  if(!comparison&&["programs","users","computers"].includes(view)&&$("enterpriseMode").value==="test_database"){work().cancel();mountNativeReport(host,{scope,lang,dimension:view,statusNode:status});return}
  const target=comparison?$("compareCount"):host;
  let panel;
  if(comparison){renderCompare();$("comparisonRows").replaceChildren();const placeholder=el("div",undefined,"compare-work");target.after(placeholder);for(const prev of $("compare").querySelectorAll(".compare-work"))if(prev!==placeholder)prev.remove();panel=backgroundPanel(placeholder,view)}
  else panel=backgroundPanel(host,view);
  const comparisonOptions=comparison?{other:$("other").value,queries:tableRecordFilters("compare","comparison"),words:Object.fromEntries(["compatible","incompatible","provisional","closed","corrected","incomplete","awaiting_close"].map(k=>[k,tr(k)]))}:{};
  const draw=prepared=>{if(generation!==analyticsGeneration||view!==requestedView)return;task?.update(lang==="ru"?"Отрисовка таблиц и диаграмм":"Rendering tables and charts");
   if(comparison){renderCompare(prepared);panel.element.parentElement?.remove()}
   else renderReport(host,data,scope,view,lang,patch=>{try{pushDrill(narrowFilters(data,filters(),patch))}catch(e){error(e)}},settings,reportConfig.pages[view],saveReportPage,reportSession(),anchor=>chartFilter(anchor),view==="analytics"?(container,scope,executive)=>renderExecutive(container,data,sourceData,scope,lang,executive):null,sourceData,id=>openDialog("settingsDialog",id),prepared);
   if(reportConfigWarning)error(Error(lang==="ru"?"Настройки отчётов повреждены; используются стандартные.":"Stored report layout invalid; defaults used."));
   afterDraw();task?.finish(lang==="ru"?"Отчёт готов":"Report ready")};
  const fail=e=>{if(generation!==analyticsGeneration||view!==requestedView)return;analyticsPending=false;task?.finish(lang==="ru"?"Ошибка фонового расчёта":"Background calculation failed");panel.error((lang==="ru"?"Фоновый расчёт недоступен: ":"Background calculation unavailable: ")+e.message,()=>{const retry=work().begin(lang==="ru"?"Локальный расчёт (возможна задержка)":"Local calculation (may delay UI)");setTimeout(()=>{if(generation!==analyticsGeneration||view!==requestedView)return;try{draw(comparison?buildComparison(data,scope,comparisonOptions.other,comparisonOptions.queries,comparisonOptions.words):null);retry.finish(lang==="ru"?"Отчёт готов":"Report ready")}catch(err){retry.finish(lang==="ru"?"Ошибка расчёта":"Calculation failed");error(err)}},0)})};
  pending=true;
  if(typeof Worker!=="function"){fail(Error(lang==="ru"?"Фоновые потоки недоступны":"Workers unavailable"))}
  else{analyticsPool??=createAnalyticsPool({size:1});analyticsPending=true;
   analyticsPool.run(scope,view,{...comparisonOptions,onProgress:p=>{if(generation!==analyticsGeneration||view!==requestedView)return;panel.update(p);task?.update(phaseLabel(p.phase),p.processed,p.total)}}).then(({report})=>{if(generation!==analyticsGeneration||view!==requestedView)return;analyticsPending=false;draw(report)}).catch(fail)
  }
 }
    else if(view==="editor"){$("rows").replaceChildren();$("prev").disabled=$("next").disabled=true;$("page").textContent="—";for(const id of ["count","known","max","mean","prelim"])$(id).textContent="—";$("chartText").textContent="";$("matrix").replaceChildren();$("chart").width=$("chart").width;const rows=filterRows(data,filters()),s=summary(rows);$("count").textContent=s.observations;$("known").textContent=s.known;$("max").textContent=fmt(s.max);let oneProduct=dimensionValues(filters().product).length===1;try{assertCompatibleChartRows(rows)}catch{oneProduct=false}$("mean").textContent=oneProduct&&s.mean!==null?String(Number(s.mean.toPrecision(6))):"—";$("prelim").textContent=s.provisional;$("unit").textContent=channels[filters().channel].unit;renderRows(rows);chart(rows)}
    else if(view==="sources")renderSourceData($("sources"),sourceData,reportData,filters(),lang);else if(["utilities","utilityAnalytics","utilitySources"].includes(view))renderUtilities($(view),sourceData,reportData,filters(),lang,view==="utilityAnalytics"?"analytics":view==="utilitySources"?"raw":"report");else if(view==="agent")renderAgentProposal($("agent"),sourceData,lang);else renderCatalog();
 }catch(e){failed=true;error(e);task?.finish(lang==="ru"?"Ошибка раздела":"Section error")}
 if(["editor","sources","compare","catalog","agent"].includes(view))applyFormLayout($(view),view);
 if(refreshSettings!==false)renderSettings();
 afterDraw();
 if(!pending&&!failed)task?.finish((lang==="ru"?"Раздел готов: ":"Section ready: ")+tr(view));
}

function resetOverviewFilters(){
 const range=recentDaysRange(new Date(),defaultPeriodDays());for(const [i,id] of ["product","user","device"].entries()){selectOptions(id,overviewOptions[i]);$(id).value=""}
 Object.entries(range).forEach(([k,val])=>$(k).value=val);$("channel").value="POLL";
}
let navigationToken=0,navigationActivity=null;
function showView(v,after=null){
 const token=++navigationToken;pendingView=v;if(["utilities","utilityAnalytics","utilitySources"].includes(view)&&view!==v)cancelUtilityWork($(view));cancelAnalytics();cancelNativeReport();cancelOverviewWork();
 navigationActivity=work().begin((lang==="ru"?"Загрузка раздела: ":"Loading section: ")+tr(v));
 for(const x of document.querySelectorAll("[data-view]")){x.classList.toggle("active",x.dataset.view===v);x.setAttribute("aria-current",x.dataset.view===v?"page":"false")}
 requestAnimationFrame(()=>setTimeout(async()=>{
  try{if(token!==navigationToken)return;await prepareView(v);if(token!==navigationToken)return;pendingView=null;navigationActivity=null;performShowView(v);after?.()}
  catch(e){if(token!==navigationToken)return;pendingView=null;navigationActivity?.finish(lang==="ru"?"Не удалось открыть раздел":"Unable to open section");navigationActivity=null;error(e)}
 },0));
}
function performShowView(v){
 if(view!==v)void auditAction("navigation");
 const previous=view,prior=filters();view=v;
 if(previous==="overview"&&v!=="overview")overviewFilters=prior;
 else if(previous==="editor"&&v!=="editor")editorFilters=prior;
 else if(previous!=="overview"&&previous!=="editor"&&(v==="overview"||v==="editor"))reportFilters=prior;
 if(v==="overview"){
  if(previous!=="overview"||!overviewFilters){resetOverviewFilters();if(overviewFilters)applyFilters(overviewFilters);overviewFilters=filters()}
 }else{
  const nextData=v==="editor"?editorData:reportData;
  if(data!==nextData||previous==="overview"){
   data=nextData;fillFilters();
   const saved=v==="editor"?editorFilters:previous==="overview"?overviewFilters:reportFilters;
   if(saved){const next={...saved};for(const id of ["product","user","device"])next[id]=compactDimension(dimensionValues(next[id]).filter(value=>scopeAvailable($(id),value)));applyFilters(next)}
   drillStack=[];page=0;resetReportZoom();
  }
 }
 view=v;$("reports").hidden=!reportViews.has(v);
 for(const k of ["editor","compare","catalog","sources","utilities","utilityAnalytics","utilitySources","agent"])$(k).hidden=k!==v;
 $("channel").disabled=["overview","sources","utilities","utilityAnalytics","utilitySources","agent"].includes(v);
  document.querySelectorAll("[data-view]").forEach(x=>{x.classList.toggle("active",x.dataset.view===v);x.setAttribute("aria-current",x.dataset.view===v?"page":"false")});setLanguage();render();if(previous!==v){document.querySelector("main")?.scrollTo({top:0});window.scrollTo({top:0})}
}
async function boot(){
  const startup=$("updateRate"),stage=message=>{startup.textContent=message;startup.setAttribute("aria-busy","true")},paint=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  stage("Загрузка каталога и исходных данных…");await paint();
  const responses=await Promise.all([fetch("catalog.json"),fetch("fixture.json")]);if(responses.some(r=>!r.ok))throw Error("Fixture assets unavailable");
  stage("Чтение каталога и исходных данных…");await paint();catalog=await responses[0].json();const raw=await responses[1].json();stage("Индексация исходных данных…");await paint();editorData=indexFixtureData(raw);
  const loading=document.createElement("p");loading.setAttribute("role","status");loading.textContent="Подготовка данных первого раздела…";$("reports").hidden=false;$("reports").replaceChildren(loading);
  await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  stage("Восстановление настроек и подготовка интерфейса…");await paint();
  data=editorData;
  if(catalog.length!==119||catalog.some((c,i)=>c.id!=="c"+(i+1)))throw Error("Invalid catalog");
  history=[{version:1,settings:{...defaultSettings}}];let invalidHistory=false;
  try{const stored=localStorage.getItem("dashspec.fixture.history.v1");if(stored)history=decodeHistory(stored,catalog)}catch{invalidHistory=true}
  settings=history.at(-1).settings;
  try{reportStoredRaw=localStorage.getItem(reportConfigKey);if(reportStoredRaw!==null){reportHistory=decodeReportHistory(reportStoredRaw);reportConfig=reportPublished(reportHistory).config}}catch{reportConfigWarning=true}
  replaceChildren("chartType",catalog.filter(x=>x.status==="fixture-renderer").map(x=>new Option(x.label,x.id)));
  fillFilters();syncControls();setLanguage();showView("overview");setupDialogs();
  addFullscreenButton($("chart").closest(".chart-panel"),lang,$("chart").closest(".chart-panel").querySelector(".panel-head"));

  try{bookmarks=readBookmarks();refreshBookmarks()}catch(e){refreshBookmarks();error(e)}
  $("saveBookmark").onclick=()=>{try{persistBookmarks(saveBookmark(readBookmarks(),{name:$("bookmarkName").value.trim(),filters:filters(),settings:validateView(settings,filters()),sourceVersion:history.at(-1).version},data,catalog));$("bookmarkName").value="";clearError()}catch(e){error(e)}};
  $("loadBookmark").onclick=()=>{try{applyBookmark(restoreBookmark(readBookmarks(),$("bookmarkList").value,data,catalog))}catch(e){error(e)}};
  $("deleteBookmark").onclick=()=>{try{const name=$("bookmarkList").value,items=readBookmarks();if(!items.some(b=>b.name===name))throw Error("Bookmark not available");persistBookmarks(items.filter(b=>b.name!==name));clearError()}catch(e){error(e)}};
  if(invalidHistory)error(Error("Invalid local history; defaults restored in memory"));
  document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>showView(b.dataset.view));
  for(const id of ["from","to","product","channel","user","device"])$(id).onchange=()=>{if(id==="from"||id==="to"){const dates=normalizeDateRange($("from").value,$("to").value,id);$("from").value=dates.from;$("to").value=dates.to}drillStack=[];page=0;resetReportZoom();render()};
  for(const id of ["sort","other"])$(id).onchange=()=>{page=0;render()};
  $("drillBack").onclick=()=>{try{if(drillStack.length){applyFilters(drillStack.at(-1));drillStack.pop();render()}}catch(e){error(e)}};
  $("enterpriseMode").onchange=()=>render();
  $("lang").onchange=()=>{lang=$("lang").value;setLanguage();render()};
  $("theme").onchange=()=>{settings=validateSettings({...settings,theme:$("theme").value},catalog);previewing=true;render()};
  $("pageSize").onchange=()=>{settings=validateSettings({...settings,pageSize:Number($("pageSize").value)},catalog);previewing=true;page=0;render()};
  $("prev").onclick=()=>{page--;render()};$("next").onclick=()=>{page++;render()};
  $("csv").onclick=()=>{try{
    if(previewing)throw Error("Publish configuration before export");
    const csv=exportFixtureCsv(data,filters(),history.at(-1).version),url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const link=el("a");link.href=url;link.download="DashSpec_fixture.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){error(e)}};
  $("search").oninput=renderCatalog;for(const id of ["catalogPreviewColor","catalogPreviewHeight","catalogPreviewLegend","catalogPreviewTarget","catalogPreviewFont","catalogPreviewX","catalogPreviewY","catalogPreviewShowValues","catalogPreviewAxes","catalogPreviewGrid","catalogPreviewRotation","catalogPreviewElevation","catalogPreviewThreshold","catalogPreviewReversalBoxes","catalogPreviewVerticalScale","catalogPreviewMarkerSize","catalogPreviewBins","catalogPreviewBandwidth","catalogPreviewCUSUM","catalogPreviewAnnotation"])$(id).onchange=updateCatalogPreview;$("catalogPreviewSaveStyle").onclick=()=>persistCatalogStyle();$("catalogPreviewResetStyle").onclick=()=>persistCatalogStyle(true);$("catalogPreviewClose").onclick=()=>{const expanded=$("catalogPreview").querySelector('.chart-fullscreen[aria-pressed="true"]');if(expanded)expanded.click();$("catalogPreview").hidden=true;catalogPreview=null};$("catalogPreviewDesigner").onclick=openPreviewInDesigner;addFullscreenButton($("catalogPreview"),lang,$("catalogPreviewHead"));$("resetFilters").onclick=()=>{for(const input of document.querySelectorAll(".dimension-search")){input.value="";input.dispatchEvent(new Event("input"))}resetColumnFilters();resetSourceControls();if(view==="overview"){resetOverviewFilters();overviewFilters=filters()}else fillFilters();drillStack=[];page=0;resetReportZoom();render()};
  $("configToggle").onclick=()=>{$("config").hidden=!$("config").hidden};
  $("preview").onclick=()=>{try{settings=validateView(draft(),filters());previewing=true;render()}catch(e){error(e)}};
  $("publish").onclick=()=>{try{const current=localStorage.getItem("dashspec.fixture.history.v1");const base=current?decodeHistory(current,catalog):history;persist(publish(base,validateView(draft(),filters()),history.at(-1).version,catalog))}catch(e){error(e)}};
  $("rollback").onclick=()=>{try{const current=localStorage.getItem("dashspec.fixture.history.v1");const base=current?decodeHistory(current,catalog):history;persist(rollback(base,Math.max(1,history.at(-1).version-1),history.at(-1).version,catalog))}catch(e){error(e)}};
  $("exportConfig").onclick=()=>{try{
    if(previewing)throw Error("Publish configuration before export");
    const body=exportConfig(history.at(-1).settings,history.at(-1).version,catalog);
    const url=URL.createObjectURL(new Blob([body],{type:"application/json"})),link=el("a");
    link.href=url;link.download="DashSpec_fixture_config.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){error(e)}};
  $("importConfig").onclick=()=>$("configFile").click();
  $("configFile").onchange=async()=>{try{
    const file=$("configFile").files[0];if(!file)return;if(file.size>16384)throw Error("Configuration exceeds size limit");
    const next=importConfig(await file.text(),catalog);settings=validateView(next.settings,filters());previewing=true;syncControls();render();
  }catch(e){error(e)}finally{$("configFile").value=""}};
  $("resetConfig").onclick=()=>{settings={...defaultSettings};previewing=true;syncControls();render()};
  let resizeTimer;window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!chartFullscreenActive()){if(reportViews.has(view)||view==="editor")render();else if(view==="catalog")drawCatalogPreview()}},120)});
}
boot().catch(e=>{const status=$("updateRate");status.textContent="Ошибка запуска: "+e.message;status.removeAttribute("aria-busy");error(e)});
