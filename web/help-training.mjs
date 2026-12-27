export const tableTopics={
trend:["Динамика","Trend","Группировка по дням; для POLL — расчётное время присутствия, с устранением наложений для пользователей. Сравнивайте одинаковые периоды и полноту.","Group by day; POLL estimated presence time, removing user overlap where applicable. Compare equal periods and coverage."],
ranking:["Рейтинг","Ranking","Группировка по измерению отчёта и выбранной метрике. Порядок показывает концентрацию, не причинность.","Group by report dimension and selected metric. Ranking shows concentration, not causation."],
heat:["Тепловая карта","Heatmap","Строка — группа, столбец — дата, ячейка — выбранная метрика. Цвет показывает интенсивность; неизвестное не равно нулю.","Rows are groups, columns dates, cells selected metric. Color encodes intensity; unknown is not zero."],
quality:["Качество записей","Record quality","Количество известных закрытых, неизвестных и предварительных записей. Доля = категория / полученные записи × 100%. Это не охват всего парка.","Counts of known closed, unknown and provisional records. Share = category / received records × 100%. Not fleet coverage."],
distribution:["Распределение","Distribution","Частоты значений или длительностей расчётных сеансов. Сумма частот равна размеру учтённой выборки; интервалы могут объединяться.","Frequencies of values or estimated session durations. Sum of frequencies equals included sample size; bins may be merged."],
sourceQuality:["Состояние источников","Source quality","Строки по каналам; сравнивайте количество и полноту отдельно от метрик, имеющих разные единицы.","Rows by channel; compare counts and coverage separately from metrics with different units."],
table:["Детализация по группам","Group detail","Группа, число наблюдений, известные значения, среднее, максимум и расчётные показатели POLL. Среднее = сумма известных / число известных; максимум не является суммой.","Group, observation count, known values, mean, peak and estimated POLL metrics. Mean = sum of known / count of known; peak is not a sum."],
gantt:["Расчётные сеансы Gantt","Estimated Gantt sessions","Последовательные пятиминутные наблюдения одной связки ПО/пользователь/ПК объединяются; пропуск разрывает сеанс. Длительность = конец − начало. Не журнал фактических запусков.","Adjacent five-minute observations for software/user/device are joined; a gap breaks a session. Duration = end − start. Not actual launch logs."],
userPeak:["Дневные пики","Daily peaks","Максимум числа уникальных активных пользователей или ПК в одном интервале дня. Не сумма дневных уникальных и не лицензии.","Maximum distinct active users or devices in one slot per day. Not daily distinct total or licenses."]
};
export function tableHelpPages(lang){const en=lang==="en";return Object.values(tableTopics).map(x=>[(en?"Analytics — table: ":"Аналитика — таблица: ")+x[en?1:0],x[en?3:2]])}
export const quiz=[
{ru:["Закуплено 20, прогноз 23. Сколько дополнительно требуется по прогнозу?","0","3","23"],en:["20 purchased, forecast 23. Additional seats?","0","3","23"],answer:1},
{ru:["POLL подтверждает выдачу лицензии?","Да","Нет","Всегда при 100%"],en:["Does POLL prove a license checkout?","Yes","No","Always at 100%"],answer:1},
{ru:["Неизвестное наблюдение следует заменить нулём?","Да","Только в графике","Нет"],en:["Replace unknown observations with zero?","Yes","Only in charts","No"],answer:2},
{ru:["Что лучше отражает типичное значение при редких больших пиках?","Медиана","Максимум","Сумма"],en:["What better represents a typical value with rare large peaks?","Median","Maximum","Sum"],answer:0},
{ru:["18 из 20 — какая пиковая загрузка?","80%","90%","110%"],en:["18 of 20 — peak utilization?","80%","90%","110%"],answer:1},
{ru:["Перед закупкой необходимо проверить…","Только цвет графика","Полноту, выдачи лицензий и договор","Только среднее"],en:["Before purchasing, verify…","Chart color only","Coverage, checkouts and contract","Mean only"],answer:1}
];
export function scoreQuiz(answers){return quiz.reduce((n,q,i)=>n+(answers[i]===q.answer?1:0),0)}
