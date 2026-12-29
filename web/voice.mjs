// Strict local UI navigation commands. No query execution, licenses, or network.
const commands={
  overview:["обзор","overview"],programs:["по программам","программы","by software","software"],
  users:["по пользователям","пользователи","by user","users"],
  computers:["по компьютерам","компьютеры","by computer","computers"],
  analytics:["аналитика","analytics"],editor:["конструктор","chart designer","designer"],
  compare:["сравнение источников","сравнение","source comparison","compare"],
  catalog:["каталог","каталог визуализаций","catalog"],
  reset:["сброс фильтров","сбросить фильтры","reset filters"],
  back:["назад по фильтрам","back through filters"],help:["справка","помощь","help"],
  settings:["настройки","settings"],dark:["тёмная тема","темная тема","dark theme"],
  light:["светлая тема","light theme"],contrast:["контрастная тема","contrast theme"],
  ru:["русский язык","russian language"],en:["английский язык","english language"],
  sources:["исходные данные по программам","software source data"],utilities:["по утилитам","by utilities"],utilityAnalytics:["аналитика утилит","utility analytics"],utilitySources:["исходные данные утилит","utility source data"],agent:["параметры агента","agent parameters"],
  today:["сегодня","today"],week:["последняя неделя","неделя","last week"],month:["последний месяц","месяц","last month"],quarter:["последний квартал","last quarter"],year:["последний год","last year"],
  clearProduct:["очистить фильтр программ","clear software filter"],clearUser:["очистить фильтр пользователей","clear user filter"],clearDevice:["очистить фильтр компьютеров","clear computer filter"],
  poll:["канал poll","канал полл","poll channel"],guard:["канал guard","канал гард","guard channel"],sessionCount:["канал сеансов","session count channel"],sessionFlex:["канал лицензий","flex license channel"],
  refresh:["обновить отчёт","обновить отчет","refresh report"],forecast:["прогноз лицензий","license forecast"],top:["в начало страницы","top of page"],bottom:["в конец страницы","bottom of page"],
  previousPage:["предыдущая страница таблицы","previous table page"],nextPage:["следующая страница таблицы","next table page"],
  exportCsv:["экспорт таблицы csv","export table csv"],fullscreen:["развернуть первый график","expand first chart"],closeFullscreen:["свернуть график","collapse chart"]
};
const normalize=text=>typeof text==="string"&&text.length<=120?text.toLowerCase().trim().replace(/[.!?]+$/u,"").replace(/\s+/gu," "):"";
export function resolveCommand(text){const q=normalize(text);return Object.keys(commands).find(k=>commands[k].includes(q))??null}
export function commandList(lang){return Object.entries(commands).map(([id,words])=>({id,phrase:words.find(w=>lang==="en"?/^[a-z]/.test(w):/^[а-яё]/u.test(w))}))}
export async function localRecognizer(api,lang,Phrase=globalThis.SpeechRecognitionPhrase){
  if(typeof api!=="function"||typeof api.available!=="function"||!api.prototype||!("processLocally" in api.prototype))throw Error("Local recognition API unavailable");
  const language=lang==="en"?"en-US":"ru-RU";
  if(await api.available({langs:[language],processLocally:true})!=="available")throw Error("On-device language pack unavailable (no automatic download)");
  const recognition=new api();recognition.processLocally=true;recognition.lang=language;recognition.continuous=false;recognition.interimResults=false;recognition.maxAlternatives=1;
  if(recognition.processLocally!==true)throw Error("Local recognition not guaranteed");
  // Optional contextual vocabulary does not change the strict command allowlist.
  if(typeof Phrase==="function"&&"phrases" in recognition){try{recognition.phrases=commandList(lang).map(c=>new Phrase(c.phrase,5))}catch{}}
  return recognition;
}
export function stopStream(stream){for(const track of stream?.getTracks?.()??[])track.stop()}
export async function openMicrophone(media,deviceId){
  if(!media?.getUserMedia)throw Error("Microphone API unavailable");
  return media.getUserMedia({audio:deviceId?{deviceId:{exact:deviceId}}:true,video:false});
}
export function rmsLevel(samples){if(!samples.length)return 0;return Math.min(1,Math.sqrt(samples.reduce((s,x)=>s+(x/128-1)**2,0)/samples.length))}
