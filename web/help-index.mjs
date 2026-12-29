// Curated single-token subject index. Titles are link targets, never index labels.
import {databaseTopicTitle} from "./help-database.mjs";
const db=[
 ["Авторизация","Authentication","requirements,odbc,troubleshooting"],["Безопасность","Security","requirements,profile,troubleshooting"],["БД","Database","overview,requirements,mapping,preflight"],["Драйвер","Driver","odbc,local,troubleshooting"],
 ["Дрейф","Drift","preflight"],["Диагностика","Diagnostics","local,metadata,troubleshooting"],["Карта","Mapping","mapping,profile,preflight"],["Ключ","Key","mapping,preflight"],["Конфигурация","Configuration","overview,odbc,profile"],
 ["Метаданные","Metadata","metadata,mapping,preflight"],["Подключение","Connection","overview,requirements,odbc,local,metadata,mapping,profile,preflight,troubleshooting"],["Порт","Port","requirements,odbc,troubleshooting"],
 ["Права","Permissions","requirements,metadata,troubleshooting"],["Профиль","Profile","profile,preflight"],["Ревизия","Revision","profile"],["Сервер","Server","requirements,odbc,metadata"],["Сертификат","Certificate","odbc,troubleshooting"],["Сеть","Network","requirements,troubleshooting"],
 ["Сопоставление","Mapping","mapping"],["Схема","Schema","requirements,mapping,metadata"],["Таймаут","Timeout","metadata,troubleshooting"],["Утилита","Utility","overview,mapping,lab"],
 ["ACL","ACL","requirements,metadata,profile"],["DBA","DBA","requirements,metadata,preflight"],["DNS","DNS","requirements,troubleshooting"],["ODBC","ODBC","odbc,local,troubleshooting"],["PostgreSQL","PostgreSQL","lab"],["Preflight","Preflight","preflight"],["SQLite","SQLite","profile,lab"],["TLS","TLS","odbc,troubleshooting"],["Windows","Windows","requirements,odbc"],
 ["Пакет","Batch","lab"],["Курсор","Cursor","mapping,lab"],["Хранение","Storage","profile,lab"],["Ошибки","Errors","troubleshooting"],["Пароль","Password","odbc,requirements"],["MSSQL","MSSQL","overview,odbc,preflight"]
];
const subjects=[
 ["Агент","Agent",/агент|agent/i],["Аналитика","Analytics",/^аналитика|^analytics/i],["Аудит","Audit",/аудит|audit/i],
 ["Версия","Version",/верси|revision|version/i],["Визуализация","Visualization",/визуализац|chart catalog|каталог диаграмм|designer/i],
 ["Выбросы","Outliers",/выброс|распределен|statistics|distribution/i],["Гистограмма","Histogram",/выбор визуализации|chart catalog|каталог диаграмм|chart designer/i],
 ["Глоссарий","Glossary",/глоссар|glossary/i],["График","Chart",/конструктор|каталог диаграмм|chart designer|chart catalog/i],
 ["Детализация","Detail",/детализац|detail/i],["Диаграмма","Diagram",/диаграмм|chart/i],["Динамика","Trend",/динамик|trend|report widgets/i],
 ["Данные","Data",/исходные данные|source data|состояние источников|source quality/i],["Закупка","Purchase",/лиценз|licen[cs]|закуп|purchase/i],
 ["Интервал","Interval",/gantt|период|interval|trend|динамик/i],["Источник","Source",/источник|source/i],["Качество","Quality",/качество|quality|полнот/i],
 ["Компьютер","Computer",/компьютер|computer/i],["Конструктор","Designer",/конструктор|designer/i],["Лицензия","License",/лиценз|licen[cs]/i],
 ["Медиана","Median",/средние|статистик|statistics|portfolio|распределен/i],["Настройки","Settings",/настройк|settings|параметр|designer/i],
 ["Наблюдение","Observation",/наблюден|observation|методы|methods/i],["Обучение","Learning",/учебн|практикум|learning|exercise/i],["Отчёт","Report",/отч[её]т|report|по программам|by software/i],
 ["Пик","Peak",/пик|peak|license|лиценз/i],["ПО","Software",/по программам|аналитика по|software analytics|by software/i],
 ["Пользователь","User",/пользовател|by users?/i],["Полнота","Coverage",/полнот|качество|quality|coverage/i],
 ["Прогноз","Forecast",/прогноз|forecast|лиценз|license/i],["Распределение","Distribution",/распределен|distribution|statistics/i],["Рейтинг","Ranking",/рейтинг|ranking|report widgets/i],
 ["Сеанс","Session",/сеанс|session|gantt/i],["Статистика","Statistics",/статистик|statistics|средние|portfolio/i],["Таблица","Table",/таблиц|table/i],
 ["Теплокарта","Heatmap",/тепловая карта|heatmap|report widgets/i],["Фильтр","Filter",/фильтр|filter|по программам|by software/i],["Экспорт","Export",/экспорт|export|designer|конструктор/i],
 ["CSV","CSV",/экспорт|export|designer|конструктор/i],["Gantt","Gantt",/gantt/i],["IQR","IQR",/выброс|статистик|statistics|glossary|глоссар/i],
 ["KPI","KPI",/kpi|показател|портфел|portfolio/i],["POLL","POLL",/gantt|аналитика — назначение|analytics — methods|glossary|глоссар/i],
 ["SQL","SQL",/^(консоль sql-запросов|sql console)/i],["SELECT","SELECT",/^(консоль sql-запросов|sql console)/i],["JOIN","JOIN",/^(консоль sql-запросов|sql console)/i],["WHERE","WHERE",/^(консоль sql-запросов|sql console)/i],["CTE","CTE",/^(консоль sql-запросов|sql console)/i],["NULL","NULL",/^(консоль sql-запросов|sql console)/i]
];
export function buildHelpIndex(pages,lang,query=""){
 const en=lang==="en",collator=new Intl.Collator(en?"en":"ru",{sensitivity:"base"}),entries=new Map();
 const add=(term,targets)=>{
  if(!targets.length)return;
  const existing=entries.get(term)||new Set();targets.forEach(i=>existing.add(i));entries.set(term,existing);
 };
 for(const [ru,eng,ids] of db){
  const titles=new Set(ids.split(",").map(id=>databaseTopicTitle(id,lang)));
  add(en?eng:ru,pages.flatMap(([title],i)=>titles.has(title)?[i]:[]));
 }
 for(const [ru,eng,pattern] of subjects){
  add(en?eng:ru,pages.flatMap(([title],i)=>pattern.test(title)?[i]:[]));
 }
 const q=query.trim().toLocaleLowerCase(lang);
 return [...entries].filter(([term])=>!q||term.toLocaleLowerCase(lang).includes(q))
  .sort(([a],[b])=>collator.compare(a,b))
  .map(([term,targets])=>({term,letter:term[0].toLocaleUpperCase(lang),targets:[...targets].sort((a,b)=>collator.compare(pages[a][0],pages[b][0]))}));
}
