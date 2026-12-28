# DashSpec — аудит кода и производительности
Дата: 28.12.2026. Кандидат для рецензирования, не релиз.

## Область и воспроизводимость
- Контрольная точка: `4e1525758b0710ddb1707b66b0c021704f1aa5cf` (Incremental DOM Rendering).
- Фактический baseline: `8dc13ad08fd45d1ce310f72cafc1a7c1e6015fa2`, PR #2. GitHub compare: 108 коммитов впереди контрольной точки, 42 изменённых файла. Контрольная точка используется для исторического сравнения, не для отката; исходные численные метрики того коммита не измерены.
- Baseline Git tree: `33fb736b4a4c398ca2893f4550b683339027f793`. Инвентаризация 277 blob-файлов; сверка локального дерева по Git SHA-1 (три редактируемых файла отличались после правок; два отсутствовавших служебных файла восстановлены по SHA).
- Пакет A: полная инвентаризация, статический обзор всех групп, целевой анализ горячих функций; не утверждается исчерпывающая построчная ручная инспекция каждого файла. Все Python AST разобраны, статические относительные JS импорты: 137 файлов, 264 связи, отсутствующие цели 0, найденные циклы 0. Это не анализ динамических импортов или всех runtime-зависимостей.

| Каталог | Файлов baseline | Область обзора |
|---|---:|---|
| web | 125 | ядро отчётов, фильтры, source pager, canvas, Gantt, workers, UI |
| src | 28 | SQL adapter, HTTP, batch, cache, analytics, access, forecast |
| tests | 39 | fixture/unit/API; браузерная приемка отдельно |
| sql | 11 | 3 миграции, enterprise draft, индексы и generation |
| contracts | 5 | schema, contracts, manifest; без изменения |
| tools | 15 | benchmark, gate, policy, browser harness |
| docs | 47 | REQUIREMENTS/MODULES/STATUS, TASKS, HANDOFF, TEST_PLAN, traceability |
| .github | 2 | Foundation и Gantt benchmark |
| root | 5 | AGENTS, README, policy/config |

## Выводы
1. Уже существуют ограниченные кэши моделей, индекс видимых интервалов, worker с typed arrays, пагинация, виртуализация многодневного Gantt, кэши source pager / отчётов / daily selections. Не заменять вторым ядром.
2. Подтверждены лишнее создание событий и сортировка для пиков выбранного диапазона, обход всех track DOM при изменении выделения, повторная статистика при изменении масштаба/страницы, полный скан видимого дня при узком zoom. Исправления, сравнение и тесты — в [benchmark](BENCHMARK_BEFORE_AFTER.md).
3. P0 = измерить браузерный отклик и блокировки, быстрые переключения дат, жизненный цикл Worker. Нужна реальная браузерная среда. Не доказана утечка; риски в MEMORY_AUDIT.
4. Сервер SQL Server остаётся обязательным целевым движком; реализация enterprise draft и test adapter не равны production. Планы, IO, блокировки и реальные ACL не проверены.
5. GitHub Actions на baseline: Foundation / Gantt завершились failure (runs 52176848910, 52176845114); API jobs возвращает steps=null, logs HTTP 404 BlobNotFound. Причина исходного падения не установлена; не ослаблять workflows. Локальная регрессия — отдельно.

См. [Top-20](HOTSPOTS_TOP20.md), [план](OPTIMIZATION_PLAN.md), [ограничения Release Gate](RELEASE_GATE.md).

### Независимая проверка 28.12.2026 (3aa3f13)
All 320 tracked blobs hash-verified; local tree equals GitHub tree. Reviewed AGENTS, requirements/registry/status, Gantt calculation, UI/Worker/cache, filter matcher, export, analytics pool, report render entry and SQL page queries. Syntax checks cover all 149 JS/MJS files; Python compileall and 299 tests, 548 Node tests after changes. This is not a completed line-by-line manual review of every module and not a real-source/security acceptance.

30-stage plan progress (not release gates):
- 1 CI failure confirmed; log retrieval previously 404, cause unproven.
- 2 browser launcher attempted, exit 127; executable absent.
- 3 independent baseline and test parity completed.
- 4–5 Worker lifecycle reviewed, messageerror recovery fixed; existing latest-wins cancellation retained, browser verification pending.
- 6 Gantt CPU optimized, heavy selection still synchronous; 7 multi-day DOM reuse pending; 8 time-indexed search already present and verified by tests; 9 incremental append copies full arrays; 10 memory budget partially implemented, leak proof pending.
- 11–15 report/app/source UI static inventory and report full-rebuild hotspot; browser profiling, virtual table and all-chart optimization pending.
- 16 wildcard optimized and measured; 17 multi-filter parity tests PASS; 18 existing sort/pager exercised, no new sort optimization; 19 existing identity indexes reviewed in Gantt, report drill indexing pending; 20 forecast benchmark executed, no new changes.
- 21–24 SQL page and generation queries reviewed statically, actual plans/indices/aggregates BLOCKED on approved environment.
- 25 selective export optimized and measured; streaming large CSV remains open.
- 26 existing monitor reviewed; no browser telemetry; 27 native 10M input processed, one-day output only; 28 100-cycle browser heap NOT RUN; 29 regression suite PASS locally; 30 Release Gate executed, all blocked.
