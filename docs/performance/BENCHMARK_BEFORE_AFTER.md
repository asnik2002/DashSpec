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
На момент этого предыдущего прогона harness не поддерживал 10M; см. расширенный прогон ниже. Это не доказательство ускорения native подготовки новым патчем, а контроль масштабируемости существующего движка.

## Follow-up 28.12.2026 — filters, source pager and forecast

Baseline: d4773db4b7f5e87722d390ce63801fe2672d4be8 (tree verified); Node v24.24.0, Linux. Run `node --expose-gc tools/benchmark-filter-forecast.mjs /path/to/baseline/web`. Deterministic synthetic data; paired A/B alternating execution order, assertions for exact parity; no production telemetry. Median/p95, ms; 7 warm-page and pager iterations, 3 cold search pairs, 5 forecast iterations. Warm means the identical query result is already cached, not a new wildcard query and not DOM latency.

| Scenario | Input | Before median / p95 | After median / p95 | Median ratio |
|---|---:|---:|---:|---:|
| Warm catalogue page | 10k | 1.206 / 1.365 | 0.005 / 0.092 | 241× |
| Warm catalogue page | 100k | 13.999 / 17.946 | 0.025 / 0.032 | 560× |
| Warm catalogue page | 1M | 179.871 / 191.964 | 0.035 / 0.055 | 5139× |
| Cold two wildcard queries | 10k | 1.804 / 2.135 | 2.455 / 3.062 | 0.73× |
| Cold two wildcard queries | 100k | 17.259 / 69.224 | 18.449 / 62.332 | 0.94× |
| Cold two wildcard queries | 1M | 220.898 / 222.672 | 202.301 / 219.695 | 1.09× |
| Annual forecast | 1000 products × 365 days | 504.971 / 680.827 | 377.921 / 669.372 | 1.34× |
| Repeated utility searches | 46 592 rows | 75.996 / 125.195 | 30.687 / 46.188 | 2.48× |

Catalogue construction: 6.876 / 35.767 / 351.778 ms, respectively; observed process RSS 53 / 128.9 / 413.3 MiB, not comparative heap allocations or evidence of no leakage. Pager retains at most one full ordered array and one current result; cache release on picker close. New sort key/direction invalidates ordered view. Browser timing, 5M/10M catalogue, source table 100k/1M and SQL NOT RUN. Microbenchmark ratios at very small durations are noisy and must not be interpreted as whole-app acceleration or CI thresholds.

### Extended native Gantt input (same date filter)

`node --expose-gc tools/benchmark-gantt-native.mjs 1 1000000 5000000 10000000`, Node v24.24.0, Linux, one run per size; range spans multiple days but output is one day only. Fixed harness assertion for inputs smaller than one lane set and allowed 10M input.

| Input | Packed build ms | Native calc ms | Output intervals | Typed buffers MiB | Process RSS MiB |
|---:|---:|---:|---:|---:|---:|
| 1 | 0.31 | 0.92 | 1 | 0.00 | 40.20 |
| 1M | 75.74 | 414.34 | 288000 | 20.03 | 166.18 |
| 5M | 372.95 | 499.09 | 288000 | 100.14 | 342.24 |
| 10M | 326.00 | 317.54 | 288000 | 200.27 | 423.77 |

All count assertions PASS. This is not an end-to-end 10M interval display or comparative speedup; warmup/GC effects are uncontrolled, and SQL, browser traces and 100-cycle leak analysis remain NOT RUN.

## Независимый повторный аудит 28.12.2026 — baseline 3aa3f13
Baseline Git tree 6db5966a41e21eafc0e37b329daaf86e064496de, 320/320 blobs hash-verified. Linux, Node v24.24.0, Python 3.12.16. Synthetic inputs only. No browser or production telemetry. Previous figures are historical, not pooled with this run.

| Operation | Input | Before median / p95 (ms) | After median / p95 (ms) | Median ratio |
|---|---:|---:|---:|---:|
| Range statistics, five windows, 10 alternating pairs | 10k | 1.163 / 2.057 | 0.335 / 0.501 | 3.47× |
| Same | 100k | 6.611 / 11.529 | 1.417 / 2.398 | 4.67× |
| Same | 1M | 115.166 / 175.833 | 71.457 / 108.201 | 1.61× |
| Cold wildcard, same indexed catalogue, 3 queries | 10k | 3.003 / 11.064 | 1.211 / 2.710 | 2.48× |
| Same | 100k | 31.315 / 39.007 | 12.003 / 15.845 | 2.61× |
| Same | 1M | 347.847 / 442.737 | 125.179 / 138.661 | 2.78× |
| JSON export, requested output only | 10k | 20.883 / 23.402 | 0.692 / 0.900 | 30.18× |
| Same | 100k | 460.748 / 608.638 | 12.535 / 37.542 | 36.76× |
| CSV export, requested output only | 10k | 33.854 / 37.027 | 31.741 / 34.174 | 1.07× |
| Same | 100k | 358.373 / 397.352 | 240.460 / 247.076 | 1.49× |

Reproduction (baseline is the pinned Git snapshot, not main):
- node --expose-gc tools/benchmark-gantt-selection.mjs <baseline>/web/poll-gantt.mjs 10000 100000 1000000
- node --expose-gc tools/benchmark-audit-hotpaths.mjs <baseline>/web

Exact parity asserted for ranges and requested export bytes; wildcard checks same indexed snapshot and alternating cold queries (12 pairs, 6 export pairs). p95 of small samples is the maximum, no claims about UI or SQL timings. The JSON speedup avoids building discarded CSV; it is not a speedup of the entire application. Gantt p95 ≥100 ms on 1M still requires background calculation or a better range index.

Single-run native preparation from 10k/100k/1M/5M/10M inputs: 19.74/56.44/205.86/205.88/307.22 ms, 10M RSS 432.68 MiB, typed arrays 200.27 MiB. Output capped at 288k (one day). Count assertions PASS; these are not paired browser/SQL benchmarks or peak-memory comparisons.
