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
{ru:["Перед закупкой необходимо проверить…","Только цвет графика","Полноту, выдачи лицензий и договор","Только среднее"],en:["Before purchasing, verify…","Chart color only","Coverage, checkouts and contract","Mean only"],answer:1},
{"ru":["Сколько строк вернёт SELECT * FROM software LIMIT 20 максимум?","До 20","Всегда 20","Все строки"],"en":["How many rows can SELECT * FROM software LIMIT 20 return?","Up to 20","Always 20","All rows"],"answer":0},
{"ru":["Какой агрегат считает уникальных пользователей?","COUNT(user_id)","COUNT(DISTINCT user_id)","SUM(user_id)"],"en":["Which aggregate counts unique users?","COUNT(user_id)","COUNT(DISTINCT user_id)","SUM(user_id)"],"answer":1},
{"ru":["Какой оператор сортирует по убыванию?","ASC","DESC","LIMIT"],"en":["Which operator sorts descending?","ASC","DESC","LIMIT"],"answer":1},
{"ru":["Как соединяются условия WHERE в поддерживаемом диалекте?","AND","OR","JOIN"],"en":["How are WHERE predicates combined in this dialect?","AND","OR","JOIN"],"answer":0},
{"ru":["Какой оператор ограничивает строки?","GROUP BY","LIMIT","AS"],"en":["Which clause limits rows?","GROUP BY","LIMIT","AS"],"answer":1},
{"ru":["Какой тип таблицы содержит закупленное количество?","software","utility_usage","software_usage"],"en":["Which table contains purchased license counts?","software","utility_usage","software_usage"],"answer":0},
{"ru":["Как получить топ-10 ПО по пользователям?","GROUP BY + ORDER BY DESC + LIMIT 10","WHERE OR","SELECT * only"],"en":["How to get top 10 software by users?","GROUP BY + ORDER BY DESC + LIMIT 10","WHERE OR","SELECT * only"],"answer":0},
{"ru":["Можно ли выполнить UPDATE в консоли?","Да","Нет, только чтение","Только с LIMIT"],"en":["Can UPDATE be executed in this console?","Yes","No, read-only","Only with LIMIT"],"answer":1},
{"ru":["Какой максимум LIMIT?","1000","10000","100000"],"en":["What is the maximum LIMIT?","1000","10000","100000"],"answer":1},
{"ru":["Что означает ошибка Numeric column required?","Неверная таблица","SUM/AVG применены к тексту","Слишком много строк"],"en":["What does Numeric column required mean?","Wrong table","SUM/AVG applied to text","Too many rows"],"answer":1},
{"ru":["Для чего GROUP BY?","Группирует строки для агрегатов","Сортирует","Удаляет дубли в исходнике"],"en":["What does GROUP BY do?","Groups rows for aggregates","Sorts","Deletes source duplicates"],"answer":0},
{"ru":["Как задать псевдоним результата?","AS","ALIAS BY","RENAME"],"en":["How to alias a result column?","AS","ALIAS BY","RENAME"],"answer":0},
{"ru":["Как задать строковое значение?","В двойных кавычках","В одинарных кавычках","Без кавычек"],"en":["How to express a string literal?","Double quotes","Single quotes","No quotes"],"answer":1},
{"ru":["Поддерживается ли HAVING?","Да","Нет","Только с COUNT"],"en":["Is HAVING supported?","Yes","No","Only with COUNT"],"answer":1},
{"ru":["Как посчитать строки группы?","COUNT(*)","SUM(*)","AVG(*)"],"en":["How to count rows in a group?","COUNT(*)","SUM(*)","AVG(*)"],"answer":0},
{"ru":["Как получить среднее закупленное число по группе?","AVG(purchased)","COUNT(purchased)","MAX(user_id)"],"en":["How to average purchased counts by group?","AVG(purchased)","COUNT(purchased)","MAX(user_id)"],"answer":0},
{"ru":["Можно ли использовать подзапрос?","Да","Нет","Только SELECT *"],"en":["Are subqueries supported?","Yes","No","Only SELECT *"],"answer":1},
{"ru":["Как сортировать по умолчанию?","ASC","DESC","Без сортировки"],"en":["What is the default sort direction?","ASC","DESC","No sorting"],"answer":0},
{"ru":["Что делает DISTINCT?","Удаляет дубли из результата агрегата/выборки","Меняет таблицу","Добавляет строки"],"en":["What does DISTINCT do?","Deduplicates selected/aggregate values","Changes the table","Adds rows"],"answer":0},
{"ru":["Сколько таблиц можно указать в FROM?","Одну","Две","Неограниченно"],"en":["How many tables can FROM specify?","One","Two","Unlimited"],"answer":0},
{"ru":["Какой источник читает консоль?","Локальные fixture-данные","PostgreSQL","SQL Server"],"en":["What does the console query?","Local fixture data","PostgreSQL","SQL Server"],"answer":0},
{"ru":["Что означает NULL в результате?","Текстовая строка","Отсутствующее значение","Число 0"],"en":["What does NULL in results mean?","Text literal","Missing value","Zero"],"answer":1},
{"ru":["Как ограничить записи с purchased выше 10?","WHERE purchased > 10","LIMIT purchased","GROUP BY purchased > 10"],"en":["How to filter purchased greater than 10?","WHERE purchased > 10","LIMIT purchased","GROUP BY purchased > 10"],"answer":0},
{"ru":["Какая функция возвращает наибольшее значение?","MIN","MAX","AVG"],"en":["Which function returns the largest value?","MIN","MAX","AVG"],"answer":1}
];
export const quizLevels=quiz.map((q,i)=>({topic:i<6?"fundamentals":i<15?"sql":i<24?"analytics":"licensing",level:i<10?"beginner":i<22?"intermediate":"advanced"}));
export function scoreQuiz(answers){return quiz.reduce((n,q,i)=>n+(answers[i]===q.answer?1:0),0)}
