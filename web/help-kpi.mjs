import {executiveLabels} from "./executive-settings.mjs";
const descriptions=[
["Число строк каталога / число уникальных пар ID продукта и версии. Не равно числу установок.","Catalog row count / distinct product ID and version pairs. Not installations."],
["Число разных пользователей с положительным POLL за период. Не равно численности отдела.","Distinct users with positive POLL in scope. Not department headcount."],
["Число разных ПК с положительным POLL. Не равно инвентарному парку.","Distinct devices with positive POLL. Not inventory size."],
["Суммарные расчётные deviceMinutes / 60. Оценка присутствия ПО, не трудозатраты.","Estimated deviceMinutes / 60. Software presence, not labor."],
["Среднее числа разных ПО по активным парам пользователь × время. Не включает пустые интервалы.","Mean distinct software per active user/time pair; empty slots excluded."],
["Максимум дневного числа разных пользователей. Оценка дневного охвата.","Maximum daily distinct users; daily reach."],
["Максимум дневного числа разных ПК. Оценка пикового дневного охвата.","Maximum daily distinct devices; peak daily reach."],
["Максимум числа положительных строк за день / 12. Пять минут на строку; не уникальные часы пользователя.","Maximum positive rows per day / 12; not unique user hours."],
["Среднее числа разных ПО по активным парам ПК × время. Характеризует многозадачность.","Mean distinct software per active device/time pair; multitasking."],
["Минимум дневного числа пользователей среди наблюдаемых понедельников–пятниц. Не учитывает праздники.","Minimum daily users on observed Monday–Friday dates; no holiday calendar."],
["Минимум дневного числа ПК среди наблюдаемых будней. Не доказывает простой всего парка.","Minimum daily devices on observed weekdays; not fleet downtime."],
["Минимум положительных строк за наблюдаемый будний день / 12. Сравнивайте покрытие.","Minimum positive rows on observed weekdays / 12; check coverage."],
["Число строк каталога без положительного наблюдения ПО. При фильтре пользователя или ПК недоступно. Не доказательство отсутствия запусков.","Catalog entries without positive software observations; unavailable with user/device filter. Not proof of no launches."],
["Число пользователей справочника с долей активных закрытых наблюдаемых дней менее 20%. При фильтре ПК недоступно; не оценка производительности сотрудника.","Directory users active on less than 20% of observed closed days; unavailable with device filter; not employee performance."],
["Максимум дневного числа разных ПК категории CAD по настраиваемым подстрокам.","Maximum daily distinct CAD devices, classified by configured substrings."],
["Положительные строки CAD / 12; затем деление на сумму дневных уникальных ПК CAD. Не часы рабочего дня.","Positive CAD rows / 12; divided by summed daily distinct CAD devices. Not workday hours."],
["Максимум числа разных ПО в одном времени наблюдения по всем выбранным ПК.","Maximum distinct software at a single observation time across selected devices."],
["Максимум числа разных пользователей в одном времени наблюдения. Не число лицензий.","Maximum distinct users at one observation time. Not license count."],
["Максимум дневного числа разных ПК SPI.","Maximum daily distinct SPI devices."],
["Положительные строки SPI / 12; среднее — на активный ПК-день.","Positive SPI rows / 12; mean per active device-day."],
["Максимум числа разных ПО по паре пользователь × время. Показывает крайний случай многозадачности.","Maximum distinct software per user/time pair; extreme multitasking."],
["Число пользователей справочника, активных во все наблюдаемые закрытые дни. При фильтре ПК недоступно.","Directory users active on every observed closed day; unavailable with device filter."],
["Максимум дневного числа разных ПК категории P&ID.","Maximum daily distinct P&ID devices."],
["Положительные строки P&ID / 12; среднее — на активный ПК-день.","Positive P&ID rows / 12; mean per active device-day."]
];
export function kpiHelp(lang){const i=lang==="en"?1:0;return executiveLabels.map((label,n)=>[(i?"Analytics — KPI ":"Аналитика — KPI ")+(n+1)+". "+label[i],descriptions[n][i]+" "+kpiFormulaNotes[n][i]])}
