# Top-20 — приоритеты по DashSpec
P0: критическая интерактивность/корректность и обязательная диагностика; P1: значимое масштабирование; P2: дальнейшая оптимизация. Статический риск ≠ подтвержденный профилем дефект. Метрики в мс, если не оговорено иначе.

| ID | P | Файл / функция | Причина / подтверждение | Действие | До → после / тест / статус |
|---|---|---|---|---|---|
| PERF-01 | P0 | web/poll-gantt.mjs:ganttRangeStats | по два объекта события на интервал глобально и по продукту, сортировка всех событий; A/B | агрегировать одинаковые timestamps | 1M median 737.312→187.671, 3.93×; 10 окон exact; исправлено |
| PERF-02 | P0 | web/poll-gantt-ui.mjs:draw / appendSelection | обход track, remove/append по каждому ряду | CSS variables на grid, pseudo-element | N удалений/созданий → 0 элементов; браузер NOT RUN; код исправлен |
| PERF-03 | P0 | web/poll-gantt-ui.mjs:draw | повтор подведения итогов при pan/page/fullscreen | last-selection cache, ключ snapshot+границы | 1M cache median 0.010 вместо нового расчёта; не end-to-end; тест PASS; исправлено |
| PERF-04 | P1 | web/poll-gantt-ui.mjs:draw | скан всех интервалов строки даже для 5 min | существующий ganttVisibleIntervals | 1M fixture / 100 lanes 0.911→0.017 median, 53.59× только поиск; исправлено |
| PERF-05 | P1 | web/poll-gantt-ui.mjs:draw / drawMulti | ключ DOM не учитывал оформление; ссылка на снятый grid | включить параметры оформления, сбросить ссылки при multi | статический дефект, timing NOT RUN; тесты fixture; код исправлен |
| PERF-06 | P0 | web/poll-gantt-ui.mjs:prepareAsync / cancelPending | switch pending перезапускает worker и pack всего массива | coalescing init, latest-wins, cancellation test | NOT RUN / требует работы |
| PERF-07 | P0 | web/poll-gantt-worker.mjs:self.onmessage | синхронный prepare блокирует очередь сообщений worker | cooperative cancellation/результаты по generation, измерить | NOT RUN / требует работы |
| PERF-08 | P1 | web/poll-gantt-ui.mjs:drawMulti | rebuild grid и canvas, хотя модель cache hit | дифф key и сохранение scroll/viewport | NOT RUN / требует работы |
| PERF-09 | P1 | web/poll-gantt-incremental.mjs:appendPackedGantt | полная копия буферов и валидация старых строк на каждый delta | chunked append с контрактом неизменяемости | NOT RUN / требует работы |
| PERF-10 | P1 | web/poll-gantt-cache.mjs:createGanttModelCache | ограничение 4 записи/1.5M, но активные модели вне лимита | бюджет heap + dispose/eviction test | NOT RUN / требует работы |
| PERF-11 | P0 | web/report-ui.mjs:renderReport | крупный метод, массовая отрисовка, chart callbacks | profile sections; keyed panel reuse | NOT RUN / требует работы |
| PERF-12 | P1 | web/report-model.mjs:selectReportRows/buildReport | повторный обход дней, object aggregates, кеш по порядку фильтров | canonical keys, bounded reuse, измерить hit/miss | NOT RUN / требует работы |
| PERF-13 | P1 | web/source-data.mjs:applyTableControls | новая сортировка при изменении query, сравнение строк | benchmark sort keys/collator; preserve null/tie semantics | NOT RUN / требует работы |
| PERF-14 | P1 | web/source-data.mjs:createSourcePager | кэш одной выборки теряется при remount | reuse по lifecycle без роста cache | NOT RUN / требует работы |
| PERF-15 | P1 | web/report-ui.mjs:showConcurrent/showProgramGantt | JSON.parse identity каждого session при drill | index по product один раз на immutable snapshot | NOT RUN / требует работы |
| PERF-16 | P1 | web/license-forecast.mjs:licenseForecast | несколько проходов и sort до 365 дней/продукт | one-pass counters, точный percentile; parity | NOT RUN / требует работы |
| PERF-17 | P1 | src/dashspec/enterprise_sql.py:_filtered_page | COUNT DISTINCT, group/sort raw facts; OFFSET | actual plan, keyset only after contract approval | NOT RUN / SQL BLOCKED |
| PERF-18 | P1 | src/dashspec/enterprise_sql.py:_generation_manifest/_checked_page | manifest scan и revision check на страницу | измерить roundtrip; сохранять fail-closed freshness | NOT RUN / SQL BLOCKED |
| PERF-19 | P1 | sql/enterprise_draft/partitioned_poll.sql | индексы product/user, проверить device и многомерные фильтры | actual plan + IO/time для 3 dimensions | NOT RUN / SQL BLOCKED |
| PERF-20 | P2 | web/analytics-pool.mjs:createAnalyticsPool | очередь 32 и worker slots, холодный старт/пересылка | profile queue, cancel, repeated report lifecycle | NOT RUN / требует работы |

PERF-01—05: код реализован, browser acceptance BLOCKED. Для каждого пункта без чисел baseline/after/speedup = NOT RUN, нельзя выдавать ожидаемую оптимизацию за измеренную.

### Independent follow-up on 3aa3f13
- PERF-01: further optimize minute-boundary deltas, bound dense buckets to 128 products (other products sparse), avoid temporary lane arrays. Exact parity and new boundary/high-cardinality test PASS; 1M median 115.166 → 71.457 ms; P0 responsiveness remains open (p95 108.201 ms before rendering).
- PERF-06/07: current source already coalesces init, uses latest-wins request IDs, cooperative worker cancellation; actual browser lifecycle still NOT RUN. Do not duplicate existing code.
- PERF-13: simple ASCII single-star glob now uses anchored prefix/suffix checks; complex Unicode/range patterns retain existing matcher. Indexed cold search 1M median 347.847 → 125.179 ms (three distinct queries); no browser claim.
- PERF-20: analytics worker messageerror previously left a promise/queue blocked. Now rejects active job, removes failed worker, permits queued job and ignores late failures. New mock test PASS.
- PERF-21: Gantt export constructed both JSON and CSV even when only one requested. Optional format keeps original combined API default; UI requests one format. 100k JSON exact bytes median 460.748 → 12.535 ms. CSV generation itself remains synchronous; streaming export NOT RUN.
- PERF-11: current renderReport still calls container.replaceChildren() and constructs many widgets; browser profile prerequisite.
- PERF-17–19: current SQL uses grouped/distinct counts, OFFSET and before/after generation manifest; retain fail-closed checks. Actual execution plans and indexing recommendations BLOCKED on approved SQL instance.
