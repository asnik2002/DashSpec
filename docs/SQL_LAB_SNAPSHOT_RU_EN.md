# M05/M06 — Local synthetic database rehearsal / Локальная репетиция подключения

Scope: M05/M06, existing C-05 fixture observations and reporting; no change to
production sources, contracts, Release Gate or the default browser fixture.

## RU

Модуль `dashspec.lab_snapshot` проверяет локальные SQLite-копии двух **синтетических**
источников, не подключается к сети и не меняет БД. Физические имена задаются
отдельным локальным JSON-профилем; не добавляйте его в Git.
Сначала проверьте каталог SQL Server штатным pilot-diagnostics/preflight.
Реальный SQL Server остаётся целевой СУБД; PostgreSQL допустим для отдельной
лаборатории, но данным модулем не запускается.

1. Создайте профиль с `scope: synthetic-lab`, объектами `process`, `catalog`,
   `utility`. Каждый содержит `schema`, `table`, `columns` (словарь
   логическое имя → точное физическое имя). Обязательные имена:
   - process: id, time, product, user, device, source, event, version.
   - catalog: id, name, group, purchased.
   - utility: time, product, user, device, form, function, project, role,
     location, version, delta.
2. Только для демонстрационных копий: источник DEMO, событие ProcessSeen,
   пользователи demo_*, компьютеры DEMO-*, ПО DEMO *. Это не классификатор
   чувствительности данных; оператор обязан выбрать только синтетический набор.
3. В корне репозитория (Windows CMD):

       set PYTHONPATH=src
       python -m dashspec.lab_snapshot --profile profile.local.json --process-file process.sqlite --utility-file utility.sqlite --start 2026-11-01 --end 2026-12-01 --fixture-out fixture.local.json --summary-out summary.local.json
       node tools/lab_snapshot_check.mjs fixture.local.json 2026-11-01 2026-11-30

   На Linux: `PYTHONPATH=src python -m dashspec.lab_snapshot ...`.
   Интервал полуоткрытый, максимум 31 день, максимум 100 000 строк каждого
   запроса. При превышении лимита — BLOCKED, не усечение. Выходные файлы должны
   быть новыми; сохраняйте их вне Git.
4. Проверка Node использует именно текущие model.mjs/report-model.mjs:
   отчёты по ПО, пользователям и компьютерам, матрицы, расчётные сеансы,
   множественный выбор. Наблюдения группируются один раз на
   ПО/пользователя/компьютер/5 минут, со всеми исходными ссылками.
   Покрытие 1 означает наличие наблюдения в синтетическом слоте, не полноту
   суток и не подтверждение использования лицензии.
5. Для утилит — количество записей, разрезы формы, функции, проекта, роли,
   места, версии; не выдумывается отсутствующий ключ. Часовой пояс, единицы
   длительности, инкремент и уникальность не подтверждены. Каталожное количество
   закупок сохраняется отдельно и NULL не преобразуется в ноль.
6. `select_plan(..., dialect="sqlserver")` возвращает параметризованный SELECT
   для проверки сопоставления. Это **не запуск SQL Server** и не утверждение о
   семантике источника. Реальный курсор, таймзона и ключ подтверждаются по
   системным каталогам и владельцем источника. Записи о лицензиях и фактическая
   длительность не выводятся из присутствия процесса. Две БД читаются отдельными
   транзакциями; общей согласованной точки снимка нет.

## EN

Use only authorized, explicitly synthetic local SQLite files. Names are configured
in a private JSON profile; never commit the mapping, raw rows or generated files.
The command above validates exact physical column spelling and local primary keys,
performs parameterized capped read-only queries, then exports existing C-05 fixture
observations and a separate utility/catalog summary. The end date is exclusive for
Python and inclusive for the Node report checker. The browser startup dataset is
unchanged. A utility snapshot is not an incremental feed; its source key, time
zone and duration unit are unknown. Purchased quantity is not measured usage.
The SQL Server SELECT planner does not connect or execute anything. PostgreSQL is
optional and not tested by this module. Production acceptance, BI reconciliation,
live catalog checks and browser import remain separate NOT RUN gates.

## Опциональная лаборатория PostgreSQL / Optional PostgreSQL lab

Microsoft SQL Server остаётся целевой СУБД, обязательные зависимости не изменены.
На собственном лабораторном компьютере, где уже установлен PostgreSQL,
используйте ранее восстановленные локальные DDL/данные, **только synthetic**.
Не направляйте этот модуль к настоящей корпоративной БД. Создание двух учебных
БД и заполнение выполняются отдельно оператором (не адаптером); ранее
подготовленный приватный SQL-файл содержит исходную реконструкцию.

Перед запуском установите в разрешённом локальном окружении `psycopg` 3 и
добавьте соответствующий профиль из предыдущего этапа. Две отдельные БД должны
иметь имена с префиксом `dashspec_lab_`; сервер только 127.0.0.1.
Используйте локальную лабораторную учётную запись с минимальными SELECT.
Пароль — локальная среда `DASHSPEC_LAB_PG_PASSWORD` или согласованный libpq
passfile; не в командной строке, Git, отчёте. Уберите переменные PG*,
чтобы исключить скрытую замену сетевых параметров libpq.
Из корня исходников (CMD, подставить приватные пути):

    set PYTHONPATH=src
    python -m dashspec.lab_postgres --profile PATH_TO_PROFILE.json --process-database dashspec_lab_programs --utility-database dashspec_lab_utilities --user lab_reader --start 2026-11-01 --end 2026-12-01 --fixture-out PATH_TO_NEW_FIXTURE.json --summary-out PATH_TO_NEW_SUMMARY.json --approved-local-lab

Примерные имена заменить на фактические имена двух **учебных** БД,
соответствующие ограничению префикса. Файлы результата новые, вне Git.
Адаптер проверяет метаданные таблицы, точное написание колонок и первичный
ключ для процессов/каталога; утилитам без ключа ничего не выдумывает.
Один read-only REPEATABLE READ снимок на каждую БД, запросы с параметрами,
5-секундный timeout и 2-секундный lock timeout, лимит 100 000 строк на таблицу,
окно 31 день. При превышении лимита — BLOCKED. SQL Server: TOP (?),
PostgreSQL: LIMIT %s; параметры дат для PostgreSQL — naive datetime.
В лаборатории предполагается timestamp without time zone; UTC процесса и
неизвестная зона утилит остаются раздельными. Общая транзакция двух БД не
обеспечивается. Развёртывание PostgreSQL, реальный запуск SQL, ACL, планы
исполнения и сопоставление реальных бизнес-показателей остаются NOT RUN.

## Локальная страница отчётов

При запуске действующего локального сервера DashSpec откройте
`http://127.0.0.1:8766/lab-report.html` (порт соответствует настройкам запуска).
Ссылка также размещена рядом с мастером SQL. Выберите файл C-05, произведённый
`lab_snapshot` или `lab_postgres`. Страница использует существующие
`model.mjs`, `report-model.mjs`, `dimension-filters.mjs`; отдельное
аналитическое ядро не создаётся. Базовый демонстрационный интерфейс и
production API не изменяются. Файл не загружается на сервер, не сохраняется
браузером; очистка убирает его из текущей страницы. Отклоняются чужие каналы,
несинтетические маркеры, повторные ссылки на записи, неподдерживаемая
семантика, более 64 MiB или 100 000 исходных наблюдений. Маркеры — защита
от ошибочного импорта, не классификатор чувствительности данных.

Разрезы ПО/пользователи/ПК, диапазон дат, wildcard OR/AND, 100-строчная
пагинация, тепловые карты, расчётные сеансы Gantt, CSV существующего ядра.
Пустые наблюдения не превращаются в нулевую загрузку; учёт выдачи лицензий,
длительность утилит и прогноз закупок не выводятся из этих данных.
Для просмотра отчёта нужен локальный HTTP-сервер (ES modules).
Встроенная SQL-консоль и основной dashboard остаются на исходной fixture.

EN: the optional PostgreSQL reader requires explicit local lab approval and
two loopback-only synthetic databases. It shares the SQLite normalizer.
The local report page accepts only the bounded C-05 lab export, processes it
in memory and reuses the canonical report/CSV functions. No production
activation, credentials, browser persistence or network data upload.

### Handoff M05/M06

Baseline `1c000220c9e0c6c90c9d4825c100d23e70748608`, PR #2.
ADS-01-FR-001–008 / AC-01–06,09,10,12: local rehearsal only.
328 Python tests PASS (5 new PostgreSQL mock tests), 4 new Node tests PASS.
30-day synthetic SQLite → C-05 → canonical Node reports PASS; 36 360 raw
process observations, 1 800 utility rows, 36 000 presence observations.
Three reports and CSV tested; browser runtime/visual acceptance NOT RUN
(no usable Chromium binary). PostgreSQL engine and driver unavailable, live
SQL PostgreSQL/SQL Server, actual incremental cursor, late amendments,
real license/utility semantic verification, BI/ACL/load/UAT NOT RUN.
No changes to contracts, source schemas or gate.
