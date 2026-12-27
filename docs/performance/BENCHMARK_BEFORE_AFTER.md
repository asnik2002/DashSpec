# Измерения до/после
Node v24.24.0 Linux, синтетические непересекающиеся пятиминутные интервалы в одном дне, 20 продуктов, 5 диапазонов (включая весь день), 10 измерений после проверки parity, чередование порядка baseline/candidate. Значения в ms, p95 по 10 точкам = worst; не браузерный end-to-end.
Команда: `node --expose-gc tools/benchmark-gantt-selection.mjs /path/to/baseline/web/poll-gantt.mjs 10000 100000 1000000` (baseline checkout HEAD из PERFORMANCE_BASELINE.json).

| Интервалы | До mean/median/p95/worst | После mean/median/p95/worst | Mean speedup | Median speedup |
|---:|---|---|---:|---:|
| 10 000 | 5.422 / 4.625 / 13.952 / 13.952 | 2.153 / 2.020 / 4.968 / 4.968 | 2.52× | 2.29× |
| 100 000 | 47.358 / 53.783 / 114.355 / 114.355 | 15.350 / 11.827 / 46.711 / 46.711 | 3.09× | 4.55× |
| 1 000 000 | 651.718 / 737.312 / 1206.841 / 1206.841 | 133.839 / 187.671 / 219.863 / 219.863 | 4.87× | 3.93× |

| Интервалы | Cache hit median / p95 | Zoom scan median → binary index median (100 lanes max) |
|---:|---:|---:|
| 10 000 | 0.023 / 0.092 | 0.126 → 0.010 |
| 100 000 | 0.009 / 0.023 | 0.796 → 0.017 |
| 1 000 000 | 0.010 / 0.011 | 0.911 → 0.017 |

Cache hit = **повтор идентичных bounds на том же snapshot**, не новый диапазон, не повторное открытие всего отчёта. Zoom scan сравнивает только поиск пересекающихся интервалов, не рендер. Сверены результаты before/after и brute force; дополнительно независимый минутный тест.
5M/10M paired selection NOT RUN (память; см. MEMORY_AUDIT).

## Оценка целей
| Цель | Результат |
|---|---|
| Gantt selection ≥5× | не достигнута по mean/median на 1M; end-to-end NOT RUN |
| Repeat report ≥3× | NOT RUN |
| Сортировка ≥2× | NOT RUN |
| DOM nodes -70% | только selection overlay: N созданных spans → 0, total DOM NOT RUN |
| UI blocking -50% | NOT RUN |
| Peak memory -25% | NOT RUN |
| Visual p95 ≤100 ms | NOT RUN; даже чистый расчёт 1M p95=219.863 ms |
| Long tasks >50ms | NOT RUN; 1M selection требует worker/индекса |
| Отсутствие утечек | NOT RUN |

## Дополнительный native benchmark (масштаб входа)
`node --expose-gc tools/benchmark-gantt-native.mjs 10000 100000 1000000 5000000`; один запуск на размер, не paired selection. Вход охватывает несколько дней; отбирается один день (максимум 288k интервалов в выходе).
| Вход | Packed build ms | Native calc ms | Выход | RSS MiB |
|---:|---:|---:|---:|---:|
| 10k | 1.96 | 47.16 | 10000 | 51.69 |
| 100k | 7.59 | 102.37 | 100000 | 93.52 |
| 1M | 68.87 | 427.16 | 288000 | 170.73 |
| 5M | 468.58 | 457.55 | 288000 | 324.14 |
10M текущий harness не поддерживает. Это не доказательство ускорения native подготовки новым патчем, а контроль масштабируемости существующего движка.
