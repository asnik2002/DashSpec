# План доработки — последовательные пакеты
Единый источник истины — PR #2; отдельный review PR направляется в его candidate, а не main. Нет автоматического merge. Каждый пакет начинается проверкой HEAD и тестом воспроизводимости.

| № | Пакет / приоритет | Работы | Критерий приёмки | Состояние |
|---:|---|---|---|---|
| 1 | A / P0 | Сверка HEAD, tree, контрольной точки, AGENTS, T00–T37 | SHA/инвентаризация, список несогласованных контрактов | Выполнено |
| 2 | A / P0 | Baseline: Node, browser trace, API, SQL, memory | одинаковый fixture, mean/median/p95/worst | Node 10k/100k/1M выполнено; остальные BLOCKED |
| 3 | B / P0 | Gantt: агрегирование событий, cache stats, overlay | exact parity, selective redraw, 5× target | Код и Node PASS; визуальная приемка BLOCKED |
| 4 | B / P0 | Gantt: rapid-date, worker init/cancel, stale generation | latest-wins, cancellation; no stale result | Требует работы |
| 5 | B / P0 | Browser trace и memory audit 100 циклов | p95 ≤100ms, no sustained leak | BLOCKED — browser |
| 6 | C / P1 | Multi-day Gantt: diff visible rows, canvas reuse | paging/scroll parity | Требует работы |
| 7 | C / P1 | Сортировка/виртуализация process/utility/analytics | ≥2× при 100k/1M, stable ties/null | Требует работы |
| 8 | C / P1 | Повторное открытие отчётов, keyed chart lifecycles | ≥3×, DOM count -70%, no stale filter | Требует работы |
| 9 | C / P1 | Filter scope canonicalization, generation invalidation | multi-select/wildcards, RU/EN, presets parity | Требует работы |
| 10 | D / P1 | SQL Server actual execution plans, reads, waits | 10k–10M, real test SQL, 3 dimensions | BLOCKED |
| 11 | D / P1 | Server API/filter catalog, safe keyset if approved | stable revision, ACL, no dirty day data | BLOCKED contract/SQL |
| 12 | D / P1 | Forecast one-pass & server aggregation | exact maturity, saturation, p95, unknown policy | Требует работы |
| 13 | E / P1 | Worker delta buffers + bounded cache | memory budget, cancel, no duplicate buffers | Требует работы |
| 14 | F / P0 | Performance regression bench and CI | explicit thresholds only after stable baseline; no waived checks | Bench реализован; CI review |
| 15 | F / P0 | RU/EN, themes, source fallback, restore/ACL/UAT/gate | все обязательные evidence PASS | BLOCKED |

## Порядок реализации
- Сначала PERF-06/07/11 — ввод пользователя и дорогостоящие сценарии. Для каждого cold/warm и сценарии 10/100/1000/5000/10000 тысяч записей при доступной памяти.
- Затем PERF-08/12–16 — единое ядро/DOM; сортировки и статистику проверять на одинаковых результатах, не заменять точные значения приблизительными.
- SQL: только тестовая согласованная БД, read-only диагностика, утверждение изменений M00/M01. Не менять production, API контракты или права.
- После каждого пакета: JS syntax, unit/contract, fixture integration, SQL/browser только при доступности, результаты PASS/FAIL/NOT RUN, commit и ревью; без архивов.
