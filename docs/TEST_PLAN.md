# Первичный QA-план / T02

Команды в разрешённом окружении с Python 3.12 и заранее установленной dev-зависимостью из requirements-dev.txt:
- python tools/check_repo.py --staged
- python tools/check_sensitive.py --staged (эвристика известных форматов ключей; не доказательство отсутствия всех секретов)
- python -m compileall -q src tests tools
- python -m unittest discover -s tests -v
- python tools/generate_fixtures.py --count 12 ( stdout; не коммитить результаты )
- python tools/release_gate.py docs/RELEASE_GATE.json (ожидается код 1, BLOCKED).
CI manual-only, не запускался: расход hosted runner не согласован. Не включать обязательный запуск до согласования квоты/runner. Статическая проверка Python syntax + тесты; независимый lint/type checker не установлен (NOT RUN).
Отдельная матрица SQL: SERVERPROPERTY version/edition, compatibility, доступ к sys metadata, разрешённый DDL отдельной тестовой БД, transaction/UTC, идемпотентные миграции, auth/RBAC, backup/restore, нагрузка. Все NOT RUN — нет разрешённого SQL Server. Запросы не выполнялись. Проверки реальных Guardant/SRC-SESS/SRC-POLL отдельно NOT RUN.
Полная приёмка §11–13 обязательна; TRACEABILITY.csv фиксирует требования и текущую фактическую обеспеченность, не угадывать PASS. G0–G5 BLOCKED, отрицательный тест FAIL/NOT RUN проверяет блокировку.

### T03/T09/T19/T20 (локальный срез)
26 unit/contract tests, включая сухую проверку checksum/DB guard, точную сетку 5 мин/DST, NULL/0, конфликт/повтор/позднее наблюдение, GCC complete/error и lmstat missing/0. SQL render — только текст, не исполнение. Источники: fixture JSON; фактический HTTP/lmutil/SQL NOT RUN. Проверки ACL/restore/upgrade/repeat на сервере обязательны. Никаких hosted CI запусков.

### T08/T10/T11/T12 (локальный срез)
25 дополнительных fixture tests: replay, конфликт, quarantine/preview, разделение каналов, границы/пересечения/неизвестная длительность, предварительность и late revisions, строгий и резервный режимы, несовместимые единицы, 0/NULL, исторический as-of, формулы и неизвестная ёмкость. Всего 51 PASS. Не утверждается прохождение полного AC. Реальные транзакции/конкурентность/ретраи SQL, durable revisions, API/ACL, выравнивание снимков, пересчёт/кеш и интеграция NOT RUN.

### T04–T07 (локальный срез)
25 новых unit/contract tests: scope/field/filter/export/change отрицательные; версия alias и as-of, граница, неоднозначность и preview; job idempotency, параллельность отдельно по каналам, истечение и продление lease, fencing, восстановление checkpoint, backoff/dead letter, cancel, replay, bounded UTC slots; C-06/C-11 schema validation и health unknown/lag/error. Всего 76 PASS. Реальные SSO/AD, ACL API/export, audit, SQL транзакции и конкурентность, остановка процесса worker, реальные health/backup/restore NOT RUN.

### T13–T15 (локальный срез)
79 Python tests PASS (3 новых: C-05 fixture schema, соответствие 119 ID, проверка локальности assets); 12 Node tests PASS (catalog, scoped filters, unknown/zero, compare compatibility, input validation, inheritance, version/publish/rollback, pagination и CSV). Всего 91, 15 новых. JS syntax PASS. Browser smoke attempted FAIL: Chromium executable отсутствует; UI interactions, visual/responsive/keyboard, browser export NOT RUN. Runtime SQL/API/ACL, performance 100k/server paging, all visualization acceptance and actual export NOT RUN. Сценарии браузера сохранены как tools/browser_smoke.py (опциональные уже установленные Playwright/Chromium, локальный HTTP только на loopback).

### T17/T18/T22–T24 (локальный срез)
29 новых Python tests (108 Python PASS + 12 Node PASS): явная история inventory/ревизии, seen vs install, unknown при неполноте, lifecycle; shared pool/units/as-of/expiry/reserve/unknown/conflict; project boundary/gap/overlap/revision; license integral/positive denominator/saturation/denial dedup and exact source; CAD version/module/Gantt interval clipping. SQL, actual inputs/reconciliation, ACL, UI, capacity/contract verification и полная приёмка NOT RUN.

### T25–T30/T33 (локальный срез)
19 new Python tests: exact currency/rounding residual/zero; C-10 scenario constraints/approval/no action; naive/seasonal temporal holdout, late lag revision, missing/provisional; JSON snapshot scope/tamper/revocation; incident suppression/escalation/ack/unknown; localized help static evidence. 1 Node test: c65/c107 typed catalog binding; 127 Python + 13 Node PASS. JS syntax/compileall PASS. Browser runtime (including new renderers/help), full catalog, actual API/ACL/SQL, forecast validation on authorized data, real reports, delivery and UAT NOT RUN.

### T31/T32 + T09/T28 (локальный срез)
14 новых Python tests: SELECT parameters/keyset/watermark/unsafe mapping/bounds; fixture import preview/replay, scope, failure/no cursor advance, atomic conflicts, allowlist; broker authorization/strict intents/channel/unknown/zero/provenance/bounds and draft confirmation. 1 новый Node test: histogram bounds/constant/right edge/unknown/zero/settings. Всего 141 Python + 14 Node PASS. Реальные SQL statement execution, corporate connectors, durable cursor/retry, C-05 service, identity, local model/voice, browser/runtime и весь каталог NOT RUN. Предыдущий browser launch FAIL (нет Chromium) не считается приёмкой.

### T16/T21/T34/T35 + T02/T28 (локальный срез)
12 новых Python tests: scoped/as-of reconciliation over C-05 fixture and priority/zero/unknown/foreign scope/conflict/versions; poll normalization + import/retry + alias + day correction + report + revocation; Guardant/FlexLM zero semantics; source health; crash after batch commit before checkpoint, replay and fencing; bounded benchmark count/negative bounds. 3 новых Node tests: ECDF, box plot, coverage/grain mismatch. 153 Python + 17 Node PASS. Benchmark stdout-only (100000 observations/1000 hosts/1000 batch; 3.264171 s normalization, 0.019234 s known-sample aggregate; batch mean ms/row p50 0.029112 p95 0.054255). Not SQL/HTTP/DB import/true concurrency or SLO; not a full performance test. Manual CI extended; hosted runs NOT RUN. SQL, actual reconciliation, real ACL, worker crash/restore/upgrade, runtime browser, 119-chart acceptance and signed UAT NOT RUN; no release gate changed.

### T02/T11/T14/T28 (локальный срез)
24 новых Node tests: 13 отдельных fixture ID — подготовка модели и проверка конечных числовых координат вызовов Canvas (mock, не скриншоты); frequency not metric sum, waterfall no gap bridge, endpoint constraints, calendar daily ambiguity/absent/zero, jitter, UTC timeline; JSON config roundtrip and negative import; provenance/UTC/coverage and scope/quality checks. 153 Python + 41 Node PASS (194). Browser smoke launch attempted with /usr/bin/chromium: FAIL exit 127, underlying Chromium executable missing; actual DOM interaction/visual/keyboard/export/119-type acceptance NOT RUN. Updated future browser smoke for 13 types and imported preview. Hosted CI and all real SQL/source/API/ACL tests NOT RUN. No release gate change.

### T02/T10/T11/T21/T28 — новые локальные проверки
3 Python regression: invalidation on state/coverage change with same evidence; zero coverage excluded even with threshold zero; unequal coverage preserves series but no delta. 12 Node: 8 per-ID model/Canvas call smoke; exact polar radius/area encoding, flat treemap area, pictorial count and capacity, integer stem-and-leaf reconstruction/rejection. 156 Python + 53 Node PASS (209). Browser smoke extended, runtime NOT RUN (previous missing Chromium executable; no changed environment). Actual SQL/source/API/ACL/restore/CI/UAT/full visual acceptance NOT RUN; no gate changed.

### T02/T06/T14/T28 — локальный срез
1 Python regression: full queue identity scan tests both orderings and rejects duplicate/non-fixture tail. 13 Node: 6 catalog per-ID model and Canvas calls; normal Q-Q quantiles, I-chart limits and gaps, signed CUSUM target/missing, Gaussian KDE integral/bandwidth, bookmark snapshot/negative scope/settings/format, empty evidence. 157 Python + 66 Node PASS (223). Browser smoke expanded to new types and bookmark restore/delete, not executed because unchanged Chromium executable blocker. Real SQL/worker/API/ACL/source/restore/CI/UAT/full visual acceptance NOT RUN; no Gate changed.

### T02/T13/T14/T28 — локальный срез
11 Node tests: date zoom narrowing, visible row drill incl. zero/null, rejected broadening/channel/stale revision, scope type, observed mean, pagination bounds, height/annotation version rollback, deterministic no-overlap beeswarm with capacity rejection, UTC linear-fit residuals, 2 per-ID model and Canvas call checks. 157 Python + 77 Node PASS (234); browser smoke extended for date zoom, table drill/back, display settings and new chart types, not run (unchanged missing Chromium executable). SQL/API/ACL/actual source/restore/CI/UAT/full visual acceptance NOT RUN; G0–G5 unchanged.

### T02/T13/T14/T28 — multi-report GUI feedback
6 Node tests: deterministic expanded data/independent channels, group and trend reconciliation across all views, source unit/filter/unknown checks, wheel/brush bounds, scope key collision, DOM/Canvas call-level multi-panel render and callbacks. 157 Python + 83 Node PASS (240). 576 representative first/last day C-05 JSON Schema validation PASS using node generated data piped to Python in-memory; no permanent generated file. Browser smoke updated, runtime/visual acceptance NOT RUN (unchanged Chromium blocker). SQL/source/API/ACL/restore/CI/UAT NOT RUN; no gate changes.

### T02/T13/T14/T28 — настройки отчёта и совместимость
6 Node regression/contract tests: isolated local page config roundtrip, invalid types/keys/bounds/quality visibility/version, reorder/drop boundaries, mixed source/definition/grain/mapping/rule/interval rejection, maturity/unknown/zero coverage rejection, incompatible comparison versions no delta. Existing report DOM/Canvas call mock expanded to area/column, pie, dot alternatives, hidden/reordered panels, settings callbacks and drag/drop, axis caption and height; not browser. 157 Python + 89 Node PASS (246). Future browser smoke covers independent layout, reload and per-page height; not executed due to prior missing Chromium executable; UI/keyboard/drag browser acceptance NOT RUN. Actual SQL/source/API/ACL/restore/CI/UAT NOT RUN; no gate changes.

### T02/T13/T14/T28 — версии и совместимые многосерийные bindings
10 Node tests: schema-1 migration preserves profile, append preview/rollback/no-op and stale revision, invalid history/required quality/size/limit, portable profile strict validation; c7/c54/c90 model + Canvas calls; missing and absent alignment, mixed scope/source/duration/version rejection; stable top-four selection across zoom. Existing mock extended for report preview banner/controls, multi-series legend click and wheel. 157 Python + 99 Node PASS (256). Future browser smoke updated, runtime NOT RUN (unchanged prior executable blocker). Actual SQL/API/source/ACL/restore/CI/UAT NOT RUN. No gate changes.

### T02/T13/T14/T28 — layout, calculated measures и три рендерера
10 Node: bounded visible widget gestures, legacy metric migration and canonical config keys, safe ratio arithmetic/null denominator, known nearest-rank quantiles, duplicate rejection, c64/c93/c100 model/Canvas calls, signed change missing/irregular timestamps, deterministic bounded hexbin/count conservation. Existing DOM mock expanded for direct drag/drop, pointer resize/cancel, keyboard and metric axis. 157 Python + 109 Node PASS (266); JS syntax/compileall PASS. Future browser smoke extended, NOT RUN (prior executable blocker unchanged). Real SQL/API/source/ACL/restore/CI/UAT NOT RUN. No gate changes.

### T13/T14/T28/T32/T33 — Settings, help, voice, report differentiation
5 Node tests: independent page semantics/default layouts with scoped reconciliation; strict RU/EN command allowlist and rejection of unknown/injected inputs; on-device recognition availability/pack fail-closed; microphone constraints and track cleanup on model mock; cross-dimension matrix positive/known counts vs source rows. Existing DOM/Canvas mock expanded for dual drill and central reusable config. 157 Python + 114 Node PASS (271). Updated actual browser smoke test invoked with /usr/bin/chromium; launch FAIL (wrapper points to missing /usr/lib/chromium/chromium), runtime NOT RUN. Physical microphone and recognition, real SQL/API/ACL/restore/source/CI/UAT NOT RUN. No gate changes.

### T10/T13/T14/T28/T33 — пятиминутные расчёты и UI
2 Python, 4 Node новых теста: duplicate raw presence, CPU=0, gap, parallel VDI union, invalid source/time, empty unknown, deterministic five-field fixture and totals, JS aligned consecutive endpoints/duplicate failure, two-way date range correction, text matching, Ctrl modifier/pointer/target threshold. Existing regression and model/Canvas tests updated for bigger fixture. 159 Python + 118 Node PASS (277). Browser smoke updated for left settings/current section, title filter, conflicting dates, actual Ctrl drag; existing browser missing executable, runtime NOT RUN. Production SQL/API/ACL/source/restore/CI/UAT NOT RUN. Release Gate unchanged.

### T10/T13/T14/T28 — user union и c57
1 новый Python и 5 Node regression tests: поздняя строка связывает две оценки независимо от порядка (отдельно PC/VDI и user); zero vs unknown, invalid maturity/coverage/evidence; user union в daily trend, ranking, heat/cross matrix; c57 aligned fixture model and Canvas calls, Pearson ±1, constant/insufficient null, pair count. 160 Python + 123 Node PASS (283). Browser smoke сценарий c57 расширен; actual browser runtime NOT RUN (предыдущий launch FAIL: missing Chromium executable). Real SQL/late revision/API/ACL/source/restore/CI/UAT NOT RUN. Gate unchanged.
