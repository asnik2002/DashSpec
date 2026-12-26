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
  ru:["русский язык","russian language"],en:["английский язык","english language"]
};
const normalize=text=>typeof text==="string"&&text.length<=120?text.toLowerCase().trim().replace(/[.!?]+$/u,"").replace(/\s+/gu," "):"";
export function resolveCommand(text){const q=normalize(text);return Object.keys(commands).find(k=>commands[k].includes(q))??null}
export function commandList(lang){return Object.entries(commands).map(([id,words])=>({id,phrase:words.find(w=>lang==="en"?/^[a-z]/.test(w):/^[а-яё]/u.test(w))}))}
export async function localRecognizer(api,lang){
  if(typeof api!=="function"||typeof api.available!=="function"||!api.prototype||!("processLocally" in api.prototype))throw Error("Local recognition API unavailable");
  const language=lang==="en"?"en-US":"ru-RU";
  if(await api.available({langs:[language],processLocally:true})!=="available")throw Error("On-device language pack unavailable (no automatic download)");
  const recognition=new api();recognition.processLocally=true;recognition.lang=language;recognition.continuous=false;recognition.interimResults=false;recognition.maxAlternatives=1;
  if(recognition.processLocally!==true)throw Error("Local recognition not guaranteed");
  return recognition;
}
export function stopStream(stream){for(const track of stream?.getTracks?.()??[])track.stop()}
export async function openMicrophone(media,deviceId){
  if(!media?.getUserMedia)throw Error("Microphone API unavailable");
  return media.getUserMedia({audio:deviceId?{deviceId:{exact:deviceId}}:true,video:false});
}
export function rmsLevel(samples){if(!samples.length)return 0;return Math.min(1,Math.sqrt(samples.reduce((s,x)=>s+(x/128-1)**2,0)/samples.length))}
