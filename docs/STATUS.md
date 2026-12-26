# Состояние проекта и Release Gate

- Базовая редакция ТЗ: 2.0 + MS-01, ADS-01, ADS-02, 26.12.2026.
- Цель: Microsoft SQL Server; версия/редакция не согласована.
- Исходные материалы: общее ТЗ, 27 модулей, шаблон AI-задачи.
- M00–M26: NOT STARTED. Контракты, исходники программы, DDL и испытания пока не реализованы.
- G0–G5: BLOCKED до выполнения требований соответствующего этапа.

Первое задание: M00, затем согласование M01 и контрактов, включая владельцев схем. Не начинать промышленную эксплуатацию. После каждого завершённого задания интегратор обновляет этот документ и записи трассируемости.

MS-01 добавлен в требования и карточки модулей. Схемы, точные интерфейсы guardennet и третьего источника, разрешения, качество исторических данных и semantics не подтверждены; уточнить на обследовании. Реальные коннекторы и тесты NOT RUN; статус разработки не изменён.

ADS-01: внешний агент уже работает, DashSpec читает БД; версия/схема/доступ к БД и фактическая задержка пока не подтверждены. M06 переопределён как адаптер P0, собственный агент исключён. ADS-02: статически обследован HTML AnalyticsDashboard_BI, 119 позиций, 105 явных карточек; исполнение не проверено. Полный каталог/конфигурационный registry и испытания ещё не реализованы; статусы модулей NOT STARTED, gates BLOCKED.

## Кандидат T00–T02 от 26.12.2026 (не main, не релиз)
- M00/M25: разработка начата. Проверяемый контрактный каркас, registry, первоначальный тестовый harness и gate готовы к рассмотрению. Заморозка и согласование отсутствуют; M01–M24/M26 NOT STARTED.
- T00 BLOCKED (инфраструктура/доступ), T01 BLOCKED (согласование контрактов/G0), T02 REVIEW (локальные unit/contract tests PASS, реальный SQL/CI NOT RUN). 0/38 VERIFIED; 3 пакета начаты.
- G0–G5 BLOCKED. [Очередь](TASKS.json) · [Передача](HANDOFF.md) · [Контракты](../contracts/README.md) · [ADR-001](decisions/ADR-001.md) · [Тесты](TEST_PLAN.md). Все 40 AC дополнений требуют фактической приёмки; структурные тесты не заменяют её.

## Кандидат T03 + независимые части T09/T19/T20 (26.12.2026)
Заказчик подтвердил пять минимальных полей агента и разрешённость документированных интерфейсов Guardant/FlexLM. Продуктовый SQL и БД агента недоступны. [ADR-002](decisions/ADR-002.md), [проект миграций](../sql/README.md). M01/M06/M09 начаты только как draft; M05 production пока не начат. T03/T09/T19/T20 BLOCKED (работа на контрактных fixtures, зависимости/SQL/интерфейсы открыты). Т00/T01 BLOCKED, T02 REVIEW; 0/38 VERIFIED, 7 пакетов начаты, 31 NOT STARTED. 26 локальных тестов PASS; SQL, соединения источников, CI, restore/ACL NOT RUN. G0–G5 BLOCKED. Не применять DDL в источниках; продолжать в едином draft PR #2.

## Кандидат T08/T10/T11/T12 (26.12.2026)
Продолжение единственного draft PR #2 от 5625838f03ea7a42fd6f37302062ce05f557b564. Начаты M05/M07/M10/M12: чистые алгоритмы batch/cursor/evidence, интервалы, зрелость, разрешение приоритета и функции метрик. 51 локальный unit/contract test PASS (25 новых); реальные SQL/API/CI/ACL/restore NOT RUN. T08/T10/T11/T12 BLOCKED до зависимостей и приёмки; T02 REVIEW; 0/38 VERIFIED, 11 начаты, 27 NOT STARTED. G0–G5 BLOCKED. Профиль приоритета не является фактическим сопоставлением систем. Подробности и ограничения — HANDOFF, TEST_PLAN.

## Кандидат T04–T07 (26.12.2026)
Продолжение draft PR #2 от ce51c9bd0e385ee7f5500264c2bd19562296a714. Независимые части M02/M03/M23/M24: fixture policy для scope/fields/actions; точные versioned aliases и неоднозначности; job state machine с lease/fence/checkpoint/retry/cancel; bounded UTC schedule; C-11 channel health. 76 локальных тестов PASS (25 новых); T04–T07 BLOCKED до интеграции и обязательных проверок. 0/38 VERIFIED, 15 начаты (14 BLOCKED, T02 REVIEW), 23 NOT STARTED. SQL/реальные источники/ACL/API/backup/restore/CI NOT RUN; G0–G5 BLOCKED. Без новых production-схем или прав.

## Кандидат T13–T15 (26.12.2026)
Ветка продолжена от 3bc5b554c1143b4a84cc9242c159625022c215d4 в draft PR #2. M13/M14/M19: оригинальный многофайловый fixture web client, 72 C-05 observations, фильтры/сравнение/настройки, 119 ID каталога (6 fixture-renderer positions, 113 NOT IMPLEMENTED), CSV с provenance и защитой от формульных инъекций. 79 Python + 12 Node tests PASS (91 совокупно, 15 новых). Browser launch FAIL (исполняемый Chromium отсутствует), runtime UI NOT RUN; production API/SQL/ACL/CI/реальные источники NOT RUN. T13–T15 BLOCKED; 0/38 VERIFIED, 18 начаты (17 BLOCKED, T02 REVIEW), 20 NOT STARTED. G0–G5 BLOCKED.

## Кандидат T17/T18/T22–T24 (26.12.2026)
Продолжение PR #2 от b875cc8114e7b136b0dad906b8c90fc0b79a813d. M04/M08/M11/M12/M15: явная fixture история установки/удаления, достоверность неиспользования, версионированные пулы/резервы/сроки, атрибуция проектов, интеграл лицензий/насыщение/отказы, интервальные отчёты по инженерному ПО. 108 Python + 12 Node PASS (120 совокупно, 29 новых); T17/T18/T22–T24 BLOCKED. 0/38 VERIFIED, 23 начаты (22 BLOCKED, T02 REVIEW), 15 NOT STARTED. Действующие SQL/источники/ACL/API/CI/restore и browser UI NOT RUN. G0–G5 BLOCKED.

## Кандидат T25–T30/T33 (26.12.2026)
Продолжение draft PR #2 от ae860cf5dc065c235bbe9438c718e375b1256349. M16/M17/M18/M14/M19/M20/M26: fixture cost allocation/FX, C-10 сценарий, временной baseline forecast, два дополнительных chart renderer (8 из 119 позиций, 111 not implemented), scoped JSON snapshot, локальные инциденты, RU/EN справка. 127 Python + 13 Node PASS (140 совокупно, 20 новых). T25–T30/T33 BLOCKED; 0/38 VERIFIED, 30 начаты (29 BLOCKED, T02 REVIEW), 8 NOT STARTED. Реальные SQL/ACL/API/источники/restore/browser/CI NOT RUN; G0–G5 BLOCKED. Никаких внешних действий.

## Кандидат T31/T32 + T09/T28 (26.12.2026)
Продолжение draft PR #2 от fef9ada42e4ddddb4bcfaac26e3ce8c937662aa3. T09: ограниченный параметризованный план SELECT с явными ключами/водяным знаком, без подключения; T31: fixture импорты внешних измерений с mapping/cursor/replay/preview; T32: fixture broker разрешённых метрик и черновиков, без LLM и внешних действий; T28: гистограмма c49 с настраиваемыми интервалами, 9/119 fixture-renderer positions, 110 NOT IMPLEMENTED. 141 Python + 14 Node PASS (155, 15 новых). T31/T32 BLOCKED, T09/T28 остаются BLOCKED; 0/38 VERIFIED, 32 начаты (31 BLOCKED, T02 REVIEW), 6 NOT STARTED. Реальный SQL/источники/ACL/интеграции/LLM/browser/CI NOT RUN. G0–G5 BLOCKED. Новые миграции не требуются для чистых fixture-функций; production ownership и контракты не изменены.

## Кандидат T16/T21/T34/T35 + T02/T28 (26.12.2026)
Продолжение draft PR #2 от f479439ac49dfcdce640cced6a40c37f128d0dee. T16: сквозные fixture-сценарии нормализации/импорта/маппинга/зрелости/ACL/экспорта; T21: версионированная scoped fixture-сверка трёх источников (четыре канала), C-08 до выбора as-of и существующего resolver, строгий/резервный/сравнение без суммы; T34: синтетическое восстановление после commit batch до checkpoint job, fencing/replay/health, не SQL restore; T35: исполняемый ограниченный benchmark 100k синтетических CPU samples/1000 hosts. T28: c27 box plot и c95 ECDF, 11/119 renderer positions, 108 NOT IMPLEMENTED; сравнение требует равного известного положительного охвата и grain. T02: ручной CI дополнен Node tests, hosted CI NOT RUN. 153 Python + 17 Node PASS (170, 15 новых); benchmark PASS (локальная CPU-нормализация 3.264171 s, известные CPU-выборки 0.019234 s; не performance SQL/API/UI). 36/38 начаты (35 BLOCKED, T02 REVIEW), 2 NOT STARTED, 0 VERIFIED. T16/T21/T34/T35 BLOCKED, G0–G5 BLOCKED. Реальный SQL/источники/API/ACL/restore/upgrade/browser/UAT/CI NOT RUN. Новых DDL и изменений контрактов нет.

## Кандидат T02/T11/T14/T28 (26.12.2026)
Продолжение draft PR #2 от c3dea1d14262ee8bf3508bfff40e3adc45a3d3f4. T28: 13 дополнительных fixture-позиций (c10/c11 frequency pie/doughnut, c15 time scatter, c21 change waterfall, c40/c111 calendar, c51/c52 endpoints slope/dumbbell, c68/c91 frequency Pareto, c73 jitter, c97 observation timeline, c108 strip). 24/119 fixture-renderer positions, 95 NOT IMPLEMENTED. Импорт ограниченного JSON только как preview, публикация новой локальной версии, экспорт сохранённых настроек; запрет смешанных scope/grain/definition/rules. T02/T11/T14: усилена fixture schema/provenance/UTC/coverage validation, отклонение неизвестного качества и конфликтного значения в сравнениях, обе зрелости показаны. 153 Python + 41 Node PASS (194 total, 24 новых Node; model/canvas-call tests, не реальная браузерная приёмка). Chromium launch FAIL exit 127 (/usr/lib/chromium/chromium отсутствует), UI/runtime NOT RUN; расширен browser smoke на будущее. 36/38 начаты (35 BLOCKED, T02 REVIEW), 0 VERIFIED; T36/T37 NOT STARTED. G0–G5 BLOCKED. SQL/источники/API/ACL/restore/CI/UAT NOT RUN, новых DDL/контрактов нет.

## Кандидат T02/T10/T11/T21/T28 (26.12.2026)
Продолжение draft PR #2 от 808b1dbf409383628079089970bab80347e8a6fe. T10/T11/T21: Python resolver теперь запрещает нулевой охват даже при min=0, delta только при одинаковом положительном охвате; изменение зрелости/охвата при прежней evidence_ref также инвалидирует производные данные. T28: 8 дополнительных fixture-позиций c2/c12/c13/c24/c39/c55/c86/c116 (6 renderer IDs; c13 и c39 отдельные позиции общих пресетов). 32/119 fixture-renderer positions, 87 NOT IMPLEMENTED, 0/119 приняты. 156 Python + 53 Node PASS (209, +15); модель и Canvas calls, не визуальная приёмка. 36/38 начаты (35 BLOCKED, T02 REVIEW), 0 VERIFIED, 2 NOT STARTED. Реальные SQL/API/ACL/источники/restore/CI/UAT/browser runtime NOT RUN; неизменный предыдущий блокер Chromium. G0–G5 BLOCKED. Без новых DDL/контрактов.
