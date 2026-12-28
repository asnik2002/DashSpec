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
