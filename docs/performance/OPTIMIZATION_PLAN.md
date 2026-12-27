# План доработки — последовательные пакеты
Единый источник истины — PR #2; отдельный review PR направляется в его candidate, а не main. Нет автоматического merge. Каждый пакет начинается проверкой HEAD и тестом воспроизводимости.

| № | Пакет / приоритет | Работы | Критерий приёмки | Состояние |
|---:|---|---|---|---|
| 1 | A / P0 | Сверка HEAD, tree, контрольной точки, AGENTS, T00–T37 | SHA/инвентаризация, список несогласованных контрактов | Выполнено |
| 2 | A / P0 | Baseline: Node, browser trace, API, SQL, memory | одинаковый fixture, mean/median/p95/worst | Node 10k/100k/1M выполнено; остальные BLOCKED |
| 3 | B / P0 | Gantt: агрегирование событий, cache stats, overlay | exact parity, selective redraw, 5× target | Код и Node PASS; визуальная приемка BLOCKED |
| 4 | B / P0 | Gantt: rapid-date, worker init/cancel, stale generation | latest-wins, cancellation; no stale result | Worker event loop (Node adapter) PASS; browser NOT RUN |
| 5 | B / P0 | Browser trace и memory audit 100 циклов | p95 ≤100ms, no sustained leak | BLOCKED — browser |
| 6 | C / P1 | Multi-day Gantt: diff visible rows, canvas reuse | paging/scroll parity | Требует работы |
| 7 | C / P1 | Сортировка/виртуализация process/utility/analytics | ≥2× при 100k/1M, stable ties/null | Повторные поиски utility: 2.48× на 46 592 строках; 100k/1M и DOM NOT RUN |
| 8 | C / P1 | Повторное открытие отчётов, keyed chart lifecycles | ≥3×, DOM count -70%, no stale filter | Требует работы |
| 9 | C / P1 | Filter scope canonicalization, generation invalidation | multi-select/wildcards, RU/EN, presets parity | OR parity, canonical report keys, cached catalogue: Node PASS; browser NOT RUN |
| 10 | D / P1 | SQL Server actual execution plans, reads, waits | 10k–10M, real test SQL, 3 dimensions | BLOCKED |
| 11 | D / P1 | Server API/filter catalog, safe keyset if approved | stable revision, ACL, no dirty day data | BLOCKED contract/SQL |
| 12 | D / P1 | Forecast one-pass & server aggregation | exact maturity, saturation, p95, unknown policy | Client one-pass and exact A/B PASS; server SQL BLOCKED |
| 13 | E / P1 | Worker delta buffers + bounded cache | memory budget, cancel, no duplicate buffers | Защита generation/dictionary/delta до allocation PASS; chunked buffers и heap budget не завершены |
| 14 | F / P0 | Performance regression bench and CI | explicit thresholds only after stable baseline; no waived checks | Paired filter/forecast bench added; hosted CI pending |
| 15 | F / P0 | RU/EN, themes, source fallback, restore/ACL/UAT/gate | все обязательные evidence PASS | BLOCKED |

## Порядок реализации
- Сначала PERF-06/07/11 — ввод пользователя и дорогостоящие сценарии. Для каждого cold/warm и сценарии 10/100/1000/5000/10000 тысяч записей при доступной памяти.
- Затем PERF-08/12–16 — единое ядро/DOM; сортировки и статистику проверять на одинаковых результатах, не заменять точные значения приблизительными.
- SQL: только тестовая согласованная БД, read-only диагностика, утверждение изменений M00/M01. Не менять production, API контракты или права.
- После каждого пакета: JS syntax, unit/contract, fixture integration, SQL/browser только при доступности, результаты PASS/FAIL/NOT RUN, commit и ревью; без архивов.

## Handoff 28.12.2026 — M12/M13/M14/M18/M25, BR-03/04/06/09, ADS-01-FR-007

PR #3, candidate/performance-audit-8dc13ad; исходный HEAD d4773db4b7f5e87722d390ce63801fe2672d4be8, tree aabf3c29ca087fc8644fa2a5a43778a224282051 (289/289 blobs SHA verified). Не изменять main, PR #2, контракты, SQL или Release Gate.
- PERF-12: канонизация OR scope до чтения кеша отчётов; индекс позиций сохраняет исходный порядок равных ключей и ограничивает кандидатов датой; summary без промежуточных массивов.
- PERF-13/14: индекс OR-выборок событий, сортировка union позиций; pager повторно использует полную сортировку неизменяемой выборки только для того же порядка. Mutable inputs остаются без кеширования.
- PERF-16: один проход по закрытым/предварительным дням, прежний порядок расчёта среднего и точный nearest-rank p95; неизвестная ёмкость и provenance без изменений.
- Picker: нормализация каталога при открытии/изменении, кеш последнего поиска, освобождение при закрытии; 100 видимых вариантов на страницу. Это не серверная виртуализация каталога.
- PERF-06/07: регрессионный тест actual worker module через Node worker_threads adapter на 50k интервалов: progress → cancel → replacement → no stale result → subsequent successful day. Browser Worker/DOM timing не подменять Node.
- A/B: см. BENCHMARK_BEFORE_AFTER.md. Повторный поиск ускорен за счёт повторного использования результата; холодные запросы 10k/100k не ускорены, построение 1M индекса ~352ms, RSS в harness ~413MiB. Нужен browser heap trace и измерения реального каталога.
- Browser smoke: BLOCKED (Playwright установлен, /usr/bin/chromium wrapper не находит /usr/lib/chromium/chromium). SQL/real API/ACL/UAT NOT RUN. G0–G5 без изменений.
- Следом: diff multi-day canvas rows, проверка лимитов памяти и generation при append, benchmark больших process/utility tables, browser trace 100 циклов, SQL actual plans при доступе, проверка hosted CI и RU/EN браузерная приёмка.
- Final local checks: 275 Python + 529 Node = 804 PASS (7 new Node tests vs baseline 522), JS syntax/compileall PASS, staged repository check 291 files/0 violations, sensitive scan 0 findings. Full Node 35.945 s; Python 4.860 s. No hosted CI claim.

### Follow-up: native 10M and incremental admission
- c0bd5820454c503cb21486ab59fe051803acb9e7 published in candidate branch, tree 78754737b79ffdebed429d2ace90718746355794 verified. Hosted CI 52185301913 FAILURE; job 161372099334 has no step summaries and log returns 404 BlobNotFound. Cause unconfirmed; no CI waiver.
- PERF-09: fail closed for invalid/unsafe generation, malformed or sparse identity dictionary, and invalid delta records before allocating output buffers. Valid delta retains old buffers untouched and exact changed-window UTC semantics; no production contract change. Full-copy append still in use, chunked storage needs design/integration.
- PERF-14 regression harness extended to 10M packed input; one-day output capped at 288k and exact count assertions pass. See paired and extended benchmark notes; no browser/SQL acceptance claim.
- Final local rerun after incremental validation: 275 Python + 531 Node = 806 PASS (9 more Node tests than initial HEAD), Node 33.232s, Python 4.278s. Native 1/1M/5M/10M harness PASS, no new archives.
