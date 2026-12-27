const rendererNotes={
line:["Соединяет последовательные значения линией по времени или порядку категорий.","Смотрите направление, скорость изменения и переломы; проверяйте одинаковые интервалы."],
pictorial:["Масштабирует повторяющиеся символы пропорционально значению.","Сравнивайте длину/число символов; декоративное заполнение может затруднить точное считывание."],
area:["Заполняет область под временным рядом.","Подходит для общего объёма; площадь визуально усиливает различия."],
"stacked-area":["Складывает несколько рядов в общую область.","Сравнивайте общий объём и вклад серий; абсолютное значение верхних слоёв зависит от нижних."],
bar:["Кодирует значение высотой столбца.","Сравнивайте категории; нулевая база важна для честного сравнения."],
"horizontal-bar":["Кодирует значения длиной горизонтальных полос.","Удобно для длинных подписей и рейтингов; сравнивайте общую шкалу."],
"grouped-bar":["Размещает значения серий рядом в каждой категории.","Сравнивайте серии внутри категории и между категориями; следите за единицами."],
"stacked-bar":["Складывает значения серий в одном столбце.","Показывает сумму и вклад; точное сравнение внутренних сегментов затруднено."],
"stacked-percent-bar":["Нормирует каждый столбец до 100%.","Показывает структуру долей, но скрывает абсолютный размер."],
pie:["Показывает категории секторами общего круга.","Сумма категорий должна иметь общий знаменатель; близкие доли трудно сравнивать."],
doughnut:["Показывает доли секторами кольца.","Проверяйте сумму и общий знаменатель; центральная область не добавляет точности."],
"polar-area":["Кодирует категории углом и радиусом/площадью сектора.","Сравнивайте циклические категории; площадь воспринимается сложнее длины."],
sunburst:["Показывает иерархические доли вложенными кольцами.","Сравнивайте уровни внутри родителя; не смешивайте разные знаменатели."],
"scatter-time":["Размещает наблюдения по двум координатам.","Ищите зависимость и выбросы; корреляция не доказывает причинность."],
"bubble-frequency":["Кодирует дополнительные значения размером маркера.","Проверьте легенду размера и не перегружайте пересекающиеся маркеры."],
heatmap:["Кодирует величину цветом в матрице категорий и периодов.","Читайте легенду и шкалу; одинаковый цвет должен означать сопоставимое значение."],
"matrix-heatmap":["Сопоставляет пары категорий цветовой интенсивностью.","Сверяйте оси и нормировку; цвет без шкалы неоднозначен."],
"profile:["Накладывает несколько сопоставимых показателей на общий профиль.","Используйте общие единицы и диапазоны; нормировка может менять смысл."],
funnel:["Показывает последовательные этапы и потери между ними.","Этапы должны быть вложенными и измеряться одинаково."],
waterfall:["Показывает накопленный вклад положительных и отрицательных изменений.","Проверяйте начальную и конечную суммы и знак вкладов."],
bullet:["Сопоставляет значение, цель и качественные диапазоны.","Цель и диапазоны должны быть явно обоснованы и иметь те же единицы."],
treemap:["Кодирует иерархические доли площадью прямоугольников.","Сравнивайте крупные блоки; подписи мелких элементов могут теряться."],
sankey:["Показывает потоки между узлами шириной связей.","Потоки должны сохранять единицы и баланс; ширина означает величину."],
default:["Использует специализированное геометрическое кодирование выбранного типа.","Сначала проверьте легенду, единицы, шкалу и обязательные поля."]
};
const rendererLabels={line:"Линейная диаграмма",bar:"Столбчатая",pie:"Круговая",doughnut:"Кольцевая",heatmap:"Тепловая карта",histogram:"Гистограмма",density:"Плотность распределения",boxplot:"Диаграмма размаха",ecdf:"Эмпирическая функция распределения"};
function algorithm(renderer){if(rendererNotes[renderer])return rendererNotes[renderer];if(renderer.includes("3d"))return ["Размещает значения в трёхмерной системе координат с перспективой и глубиной.","Проверяйте ориентацию, масштаб осей и перекрытие точек; перспектива искажает расстояния."];if(renderer.includes("histogram"))return ["Группирует числовые наблюдения в интервалы и считает частоты.","Ширина интервала влияет на форму; показывайте размер выборки и границы корзин."];if(renderer.includes("density"))return ["Сглаживает распределение наблюдений ядром.","Полоса сглаживания меняет детализацию и может скрыть локальные пики."];if(renderer.includes("box"))return ["Показывает медиану, квартили и статистические выбросы.","Уточняйте правило выбросов; отдельные точки не обязательно являются ошибками."];if(renderer.includes("ecdf"))return ["Показывает долю наблюдений не выше заданного значения.","Сравнивайте одинаковые выборки и единицы; ступени отражают фактические значения."];if(renderer.includes("sankey"))return rendererNotes.sankey;if(renderer.includes("waterfall"))return rendererNotes.waterfall;if(renderer.includes("funnel"))return rendererNotes.funnel;if(renderer.includes("bullet"))return rendererNotes.bullet;if(renderer.includes("treemap"))return rendererNotes.treemap;if(renderer.includes("scatter")||renderer.includes("bubble"))return rendererNotes["scatter-time"];if(renderer.includes("area"))return rendererNotes.area;if(renderer.includes("bar"))return rendererNotes.bar;return rendererNotes.default}
export function chartPassport(entry,index,summary,lang="ru"){
 const en=lang==="en",a=algorithm(entry.renderer),multi=entry.dataset_shape==="multi-series",matrix=entry.dataset_shape==="matrix";
 const purpose=en?"Purpose: "+summary:"Назначение: "+summary;
 const fields=entry.required_fields.join(", ");
 const shape=en?"Data contract: "+entry.dataset_shape+". Required fields: "+fields+".":"Контракт данных: "+entry.dataset_shape+". Обязательные поля: "+fields+".";
 const method=en?"Rendering: "+a[0]:"Алгоритм: "+a[0];
 const reading=en?"Interpretation: "+a[1]:"Интерпретация: "+a[1];
 const limit=en?(multi?"Compare only series with matching units, definition version and grain. ":"")+"Catalog status "+entry.status+"; acceptance "+entry.acceptance+". Preview is based on fixtures, not proof of production readiness.":(multi?"Серии можно сопоставлять только при одинаковых единицах, версии определения и зерне агрегации. ":"")+`Статус реализации: ${entry.status}; приёмка: ${entry.acceptance}. Предпросмотр на демонстрационных данных не подтверждает готовность к промышленному применению.`;
 const quality=en?"Before drawing, verify data coverage, null handling, aggregation grain, time zone and whether zero is a real zero.":"Перед построением проверьте полноту данных, обработку пропусков, уровень агрегации, часовой пояс и то, что ноль действительно означает нулевое значение.";
 return {id:entry.id,label:entry.label,purpose,shape,method,reading,quality,limit,category:matrix?"matrix":multi?"multi-series":entry.dataset_shape};
}
export function chartPassportSections(passport,lang="ru"){const en=lang==="en";return [[en?"Purpose":"Назначение",passport.purpose],[en?"Data and fields":"Данные и поля",passport.shape],[en?"How it is calculated":"Как формируется",passport.method],[en?"How to interpret":"Как интерпретировать",passport.reading],[en?"Quality checklist":"Проверка качества",passport.quality],[en?"Limitations and acceptance":"Ограничения и приёмка",passport.limit]]}
