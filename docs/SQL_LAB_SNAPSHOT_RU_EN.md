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

## Повторное чтение изменяемого окна / Bounded overlap synchronization

M05/M06/M24. `dashspec.lab_sync` — **отдельная синтетическая репетиция**, не
промышленное хранилище и не новый контракт. Использует те же чтения SQLite /
опционального локального PostgreSQL и нормализацию C-05, что и предыдущие
этапы. Исходные базы не изменяются. Локальная SQLite-копия кеша с отдельным
application_id и версией формата хранится вне Git, не подменяет БД источников.

Из корня исходников (CMD, подставить свои приватные пути):

    set PYTHONPATH=src
    python -m dashspec.lab_sync sync --profile PATH_TO_PROFILE.json --cache PATH_TO_NEW_CACHE.sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite --start 2026-11-01 --end 2026-11-29 --approved-local-lab
    python -m dashspec.lab_sync sync --profile PATH_TO_PROFILE.json --cache PATH_TO_CACHE.sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite --start 2026-11-01 --end 2026-12-01 --overlap 2 --approved-local-lab
    python -m dashspec.lab_sync status --profile PATH_TO_PROFILE.json --cache PATH_TO_CACHE.sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite
    python -m dashspec.lab_sync export --profile PATH_TO_PROFILE.json --cache PATH_TO_CACHE.sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite --fixture-out PATH_TO_NEW_FIXTURE.json --summary-out PATH_TO_NEW_SUMMARY.json

PostgreSQL: вместо двух --*-file задайте `--backend postgresql
--process-database LAB_DB1 --utility-database LAB_DB2 --user lab_reader
--port 5432`. Ограничения loopback, префикса БД и запрета production прежние
(драйвер psycopg не является обязательным). Операция sync требует
--approved-local-lab; status/export не подключаются к источникам.

- Контрольная точка — **конец успешно прочитанного полуоткрытого окна**,
  не watermark изменения строк. В пределах сохранённого интервала 1–31 день
  повторно читаются последние N дней (по умолчанию 7, максимум 31), плюс
  новые дни. Ранее сохранённые дни остаются. Запрещены разрыв окна и обратный
  ход контрольной точки. Явное смещение начала вперёд исключает старые дни.
- Внутри окна строки процессов сравниваются по стабильному локальному PK и
  хешу нормализованного исходного содержимого. Изменение версии, позднее
  событие, исчезновение из повторного снимка различаются. Отсутствие в
  снимке **не является доказательством удаления в исходной системе**.
  Перемещение ключа за пределы перечитывания, приводящее к дубликату,
  блокирует коммит; расширьте overlap для согласованной повторной проверки.
  Поздние события вне перечитываемого окна иначе не обнаруживаются.
- Утилиты без ключа перечитываются как мультимножество: одинаковые строки
  сохраняют кратность, нельзя установить идентичность или индивидуальную
  редакцию. Не выводится длительность или часовой пояс.
- Кеш ограничен 100 000 строками на набор и 64 MiB JSON. Нормализация всей
  сохранённой выборки выполняется после каждого чтения. Текущий каталог
  применяется ко всему кешу; исторические редакции каталога не моделируются.
  При сбое/лимите/ошибке проверки транзакция откатывается, предыдущий снимок
  и контрольная точка остаются. Хеш локального профиля/источников препятствует
  случайному повторному использованию чужого кеша. Это не защита от
  намеренной локальной модификации; оператор отвечает за доступ к кешу.
- По умолчанию нет автоповтора. Только для явно временной ошибки
  локальной лаборатории разрешается --retries 1 или 2 (паузы 1/2 с).
  Недопустимые данные, неизвестные ошибки, права и конфликт ключей не
  повторяются автоматически. SQLite-блокировки ограничены таймаутом
  подключения; гарантии общего времени SQL-запроса нет.
- Журнал последних 100 попыток хранит время, категорию ошибки и агрегаты
  изменения, но не адреса, пароли или сырые ошибки. Полный журнал версий
  строк, реальные права, резервное восстановление и юридически значимый
  аудит пользователя позже. Импорт status JSON в страницу локальной
  лаборатории отображает контрольную точку, время успешной загрузки,
  последнее событие ПО и состояние попытки; это не live-monitoring.
  Полнота источника и фактическая задержка явно неизвестны.

EN: a bounded local cache replaces the reread interval atomically, compares
stable process IDs and utility multisets, saves a redacted attempt journal,
and keeps the old checkpoint on failure. It is not a true modification
watermark or complete history; old late data outside the overlap cannot be
detected. Export remains existing C-05; PostgreSQL live tests NOT RUN.

### Handoff

Baseline `e818829a4195bd37d77b853ab9daa232abaec61e`, PR #2.
ADS-01-FR-001–008 / AC-01–06,09,10,12; M24/C-11: local rehearsal only.
335 Python tests PASS, 5 lab Node tests PASS, 7 new persistent-cache tests
and 1 status model test. Fresh local SQLite trial: initial 28 days, 2-day
overlap + 2 new days, 1 late row, 1 changed row, 1 extra utility occurrence.
Final 36 361 process / 1 801 utility / 36 001 presence observations; export
exactly equals full reread; repeat idempotent in data content.
Real PostgreSQL/SQL Server, browser runtime, authenticated audit, live
watermark/ACL/BI/load/UAT NOT RUN. No archive, production, contract or gate
change.

## Учёт прав и прогноз потребности / Entitlement and demand rehearsal

M08/M17/M18, synthetic lab only. Новый отчёт `dashspec.lab_license`
считывает каталог ПО и отдельную таблицу прав в режиме чтения. Все программы
из каталога остаются в таблице, даже если нет наблюдений. Закупленный объём
в каталоге, действующие права и пиковый спрос не являются одним показателем.

Дополнительное локальное сопоставление (только пример условных имён):
```json
{"scope":"synthetic-lab-license",
 "semantics":"synthetic-per-app-concurrent-total-half-open-null-open",
 "table":"entitlement",
 "columns":{"id":"id","product":"product","capacity":"capacity",
            "valid_from":"valid_from","valid_to":"valid_to"}}
```

Точные регистр и имена проверяются по метаданным, ID — одиночный PK.
Семантика примера: одна действующая строка на приложение, общий объём
одновременных мест, даты [начало, конец), NULL конца — открытый срок.
Пересечения не суммируются: права неизвестны. Схема PostgreSQL берётся из
сопоставления каталога; допускается только локальная лабораторная БД
`dashspec_lab_*`, транзакция read-only / repeatable read. Не используйте
пример как подтверждение физической схемы или лицензионных условий production.

    python -m dashspec.lab_license --profile PATH_TO_PROFILE.json --license-mapping PATH_TO_MAPPING.json --process-file PATH_TO_PROCESS.sqlite --as-of 2026-12-01 --report-out PATH_TO_NEW_REPORT.json --approved-local-lab

Для PostgreSQL замените --process-file на
`--backend postgresql --database dashspec_lab_programs --user lab_reader`.
Целевая промышленная СУБД остаётся SQL Server.

Опциональный --seat-daily PATH_TO_FIXTURE.json принимает исключительно
отдельный синтетический набор:
```json
{"scope":"synthetic-lab-seat-daily","data_mode":"fixture",
 "source_id":"SRC-SESS","channel_id":"SESS-FLEX","unit":"concurrent_seat",
 "rows":[{"product_id":1,"day":"2026-11-30","recorded_day":"2026-12-01",
          "revision":1,"peak":8,"coverage":1,"day_status":"closed"}]}
```
- POLL и присутствие процессов не считаются выдачей мест. История 31-дневного
  POLL-кеша не является годовой историей лицензий.
- Год = 365 предыдущих закрытых календарных дней, полугодие = 183.
  Максимумы публикуются только при полной истории соответствующего окна.
  Отдельно показывается наблюдавшийся максимум неполной истории.
  Для расчёта насыщения нужен известный положительный исторический объём прав.
  Среднее отношение дневного пика к правам не является долей занятого времени.
- Сценарий: максимум годового пика и 30-дневного сезонного baseline,
  усиленного положительной тенденцией (последние/первые 30 дней полугодия).
  При двух и более днях с дневным пиком >= 100% применяется +5% с округлением
  вверх; это выбранное лабораторное правило, не договорная норма.
  Дефицит = max(0, потребность - действующие права); свободный резерв отдельно.
  При неполной истории или неизвестных необходимых правах докупка неизвестна.
  Оплата технической поддержки не выводится из числа мест.
- Импорт JSON в `web/lab-report.html` добавляет самостоятельную компактную
  таблицу, без изменения существующего POLL/Gantt и промышленного API.
  Ограничения: 500 приложений, 100 000 строк прав, 200 000 строк дневных пиков;
  общий доступ к пулам, действительные договоры и выдача/возврат не подтверждены.

EN: read-only mapped local catalogue and entitlement data; unknown or
overlapping rights stay unknown. An independent synthetic daily concurrent-seat
fixture supplies closed-day peaks. Complete trailing 365/183-day windows are
required for their respective peaks. The seasonal 30-day forecast with half-year
trend and a rounded-up 5% uplift after at least two saturated days is a scenario,
not procurement authorization. Support renewal, shared pools, and real checkout
evidence remain unconfirmed. Import the resulting JSON into the lab report page;
no production API or schema changes.

### Handoff — license rehearsal
Baseline `e3163dcdc0c28abe667bd51929aa92951452405d`, PR #2.
ADS-01-FR-001–008 / M08, M17, M18: local fixture only.
345 Python tests PASS (10 new), 6 lab Node tests PASS (1 new incl. license model).
Real SQLite CLI trial: six apps, five entitlement rows, 730 daily seat rows;
both report variants accepted by JS model. Source SHA-256 unchanged.
Known 10 seats, annual peak 10, two saturation days -> scenario 11, gap 1;
20 seats / peak 12 -> scenario 12, gap 0. Without seat data: unknown demand.
PostgreSQL adapter test uses mocked driver, not live PostgreSQL. SQL Server,
browser runtime, contract confirmation, production data and Release Gate NOT RUN.
No archive or changes to public contracts.

## Сравнение физических схем и контроль качества / Schema and data rehearsal

M05/M06/M24: только явно согласованная локальная синтетическая лаборатория.
Источники production не опрашиваются. MS SQL Server остаётся целевой СУБД.

### 1. Сопоставление SQL Server с локальной копией

Вход: существующий локальный приватный `--private-out` из sql-wizard
(metadata_only, обе БД), а также отдельный профиль, указывающий только
согласованные локальные таблицы. Пример условных имён:

```json
{"scope":"synthetic-lab-compat",
 "programs":{"schema":"demo","table":"programs"},
 "utilities":{"schema":"demo","table":"utilities"}}
```

    python -m dashspec.lab_compat --sql-review PATH_TO_PRIVATE_REVIEW.json --local-profile PATH_TO_LOCAL_PROFILE.json --backend sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite --approved-local-lab

Для PostgreSQL вместо файлов:
`--backend postgresql --process-database dashspec_lab_programs --utility-database dashspec_lab_utilities --user lab_reader`.
Используются существующие ограничения loopback/read-only/repeatable-read,
явное имя dashspec_lab_* и таймауты. Две отдельные БД или файла обязательны.
SQLite не имеет схем в данном режиме, имя таблицы проверяется буквально.
SQL Server не соединяется: сравнение выполняется с уже сохранёнными метаданными.

Проверки для каждого логического поля: точное физическое имя (без нечёткого
поиска), NULL, диапазон целого, ёмкость текста, precision/scale десятичного,
тип/точность временного поля. Смещение времени, исходная часовая зона,
коллация, кодировки, округление, бизнес-значения и ограничения требуют
отдельного подтверждения. Даже совместимые типы имеют REVIEW, а не PASS.
SQLite динамическая типизация; её affinity не является доказательством
совместимости. Проверяется объявленный одиночный непустой уникальный ключ,
без частичного/функционального индекса. Для локальных таблиц считаются
объявленные внешние ключи и количество маппированных полей, участвующих в них.
Для SQL Server FK не были записаны в предыдущем wizard snapshot: NOT RUN.
FK не выводятся из совпадения названий. Фактическое соблюдение FK не доказано.
Каждый источник имеет отдельное состояние, отсутствующая локальная БД не
мешает проверке доступной второй. В итоговый отчёт попадают только логические
алиасы и категории; физические имена, данные и реквизиты не выводятся.
Лимит метаданных 256 строк каждого набора, превышение блокирует проверку.

### 2. Полная ограниченная проверка локальных таблиц

    python -m dashspec.lab_quality --profile PATH_TO_EXISTING_LAB_PROFILE.json --backend sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite --start 2026-11-01 --end 2026-12-01 --limit 100000 --batch-cap 10000 --approved-local-lab

Для PostgreSQL применяются те же параметры БД и пользователя, что выше.
Используется существующий профиль synthetic-lab с catalog/process/utility.
В отличие от обычного импорта проверка считывает ограниченные полные таблицы,
поэтому замечает NULL/невалидную дату, которая не попала бы в SQL-фильтр.
Если хотя бы одна таблица превышает лимит, её результат BLOCKED и количество
не выдаётся как полное. Другая доступная таблица проверяется независимо.
Граничный интервал 1–31 день, даты явно half-open. Проверяются:
- каталог: тип и уникальность ID, маркеры DEMO, недопустимый объём закупки,
  повторяющиеся имена, NULL;
- процессы: дубли ID, нарушенные ссылки на каталог, маркеры/семантика событий,
  некорректные timestamp, timestamp со смещением, вне окна, точные повторы и
  повторы 5-минутного присутствия;
- утилиты: маркеры, время, NULL, нечисловой delta, одинаковые записи (не
  обязательно дубликаты), совпадение имени с каталогом только как подсказка.
  Никакой выдуманной идентичности, часовой зоны, длительности или выдачи мест.
  Если каталог не прошёл проверку, проверка ссылок/имён неизвестна.
- наблюдения по календарным дням, включая дни с нулём наблюдений. Это не
  подтверждение отсутствия использования, полноты или периода закрытия.
  Coverage всегда unknown, независимые снимки не атомарны между БД.

Проверка формирует предварительный пакетный план из смежных целых дней
для существующего lab_sync, с лимитом на каждую таблицу. Если день или
каталог превышает заданный batch-cap, либо качество не допущено, план
не формируется. Уменьшить интервал, выбрать допустимый cap или согласовать
более мелкий курсор; не делить/пропускать строки автоматически.
План не выполняет загрузку, не проверяет изменение данных после снимка и
не подтверждает полноту. Ограничение количества строк не является гарантией
процессорного, сетевого или байтового лимита: этот режим не предназначен
для больших production-таблиц. Потоковое чтение с составным курсором —
отдельный следующий этап.

Оба CLI выводят redacted JSON в stdout. Импортируйте его в соответствующий
новый раздел страницы `web/lab-report.html`. Там отображаются только
прошедшие проверку формата логические поля/статусы, количества, дни и план;
не происходит изменения отчёта C-05 или состояния соединения.

EN: compare captured SQL Server private metadata against explicit local
SQLite or loopback PostgreSQL metadata. Require exact names, inspect nullability,
integer/text/decimal/timestamp capacities, declared non-null unique key and
local declared foreign keys. No actual source access or semantic equivalence
claim. Full bounded local synthetic scans count invalid timestamps even outside
the date predicate, invalid IDs, orphan references, repeated observations,
NULL and identical utility occurrences. Missing evidence remains unknown.
Contiguous whole-day advisory batch plans are based on observed counts only;
oversized days, oversized catalogue or blocked quality prevent planning.
Import the two redacted JSON reports in the lab UI. SQL Server/PG live tests
and browser acceptance remain NOT RUN.

### Handoff — 29.12.2026

Baseline 1512d5500e74f20ad3b12c90ad6b2abfae020fd2, DRAFT PR #2.
M05/M06/M24, ADS-01-FR-001–003/008, MS-01-AC-11/15.
379 Python tests PASS (+17), 12 targeted Node tests PASS (+2).
Actual SQLite full scan: 6 catalogue rows, 36 360 process rows,
1 800 utility rows, 360 repeated presence buckets, 1 770 identical utility
occurrences (not proven duplicates), 4 proposed batches with <=10 000 rows
per source. SHA-256 of both sources unchanged. Separate real SQLite
compatibility rehearsal using synthetic SQL Server metadata: each local
table has a stable key and one declared FK. Both CLI JSON results accepted
by JS models. PostgreSQL tests use mock driver; real PostgreSQL/SQL Server,
production metadata/rows, browser execution, actual large history load,
integrated ACL/Release Gate NOT RUN. No archive or production changes.

## Исполнение пакетного плана / Durable batch execution

Новый CLI `python -m dashspec.lab_batch` исполняет допустимый план
`lab_quality` в отдельной локальной SQLite-очереди. Используются тот же
профиль, синтетические источники и аналитическое ядро, что и у `lab_sync`.
Обязательные общие параметры для каждой команды (SQLite):

    --profile PATH_TO_LAB_PROFILE.json --queue PATH_TO_NEW_QUEUE.sqlite --backend sqlite --process-file PATH_TO_PROCESS.sqlite --utility-file PATH_TO_UTILITY.sqlite --approved-local-lab

Для loopback PostgreSQL вместо файлов указываются
`--backend postgresql --process-database NAME --utility-database NAME --user USER --port 5432`.
К общим параметрам добавьте действие и соответствующие параметры:

| Действие | Параметры | Результат |
| --- | --- | --- |
| init | --start 2026-11-01 --end 2026-12-01 --batch-cap 10000 | Свежая проверка качества и новая очередь |
| run | --max-batches 1 | Следующий пакет, сохранение контрольной точки |
| run | --max-batches 4 | До четырёх следующих пакетов |
| status | | Обезличенное состояние без чтения источников |
| run | --retry-failed | Явная повторная попытка первого заблокированного пакета, до трёх попыток всего |
| export | --fixture-out NEW_FIXTURE.json --summary-out NEW_SUMMARY.json | Только COMPLETE; новые файлы |
| handoff | --overlap-cache NEW_OVERLAP.sqlite | Только COMPLETE; новый кэш lab_sync, без повторного чтения |

Каждый успешный пакет атомарно фиксирует данные и checkpoint (верхняя
исключительная дата). После остановки следующий вызов продолжает с первого
незавершённого пакета. При ошибке прежний checkpoint сохраняется, а очередь
BLOCKED до явного retry. При изменении наблюдавшегося количества, каталога
после первого пакета или обнаружении повторного ключа процесс останавливается.
Не менять профиль/источники между вызовами; существующую очередь или
overlap-кэш не перезаписывать. После handoff использовать обычный
`lab_sync sync` с теми же профилем, источниками и новым кэшем, задавая
перекрытие и следующий допустимый интервал. Исходная очередь сохраняется без изменений.
Импорт JSON от init/run/status в новый блок страницы `web/lab-report.html`
показывает процент, checkpoint, попытки, количества и безопасную категорию
ошибки. Локальная страница не запускает сервер, не меняет подключение или C-05.

Ограничения: до 31 дня/31 пакета, до 100 000 накопленных строк каждой
таблицы, до 64 MiB сериализованного снимка. Каждое действие читает
ограниченный снимок; это не потоковая многолетняя загрузка. Скорость
считает строки успешных пакетов на их суммарное измеренное время
(без init/export, междузапусковых пауз и неудачных попыток). Изменение
данных без изменения количества не всегда выявляется; независимые БД
не образуют единого транзакционного снимка, completeness остаётся
unverified, production_ready=false. Контрольная сумма кэша выявляет
случайное повреждение, но не заменяет криптографическую аутентификацию.

EN: initialize a fresh quality-approved, bounded synthetic lab queue;
run one or more contiguous batches, inspect redacted status, and explicitly
retry a blocked batch (three attempts total). A successful transaction
commits snapshot and checkpoint together. Resume after interruption without
discarding completed batches. Export only a complete queue or hand it off
to a new existing-engine overlap cache, without rereading the sources.
Import status JSON into the lab report UI. No source writes, no global
cross-database consistency proof, no production connector or readiness claim.
Limits: 31 days/batches, 100,000 retained rows per table, 64 MiB snapshot.

### Verification — 29.12.2026

Actual local SQLite rehearsal, four separate CLI run invocations:
9,696 + 9,696 + 9,696 + 7,272 process rows and
480 + 480 + 480 + 360 utility rows. Final checkpoint 2026-12-01.
All 38,160 source records reconciled; exported fixture and summary exactly
equal the direct full-window snapshot (36,000 C-05 presence slots).
Both source SHA-256 hashes unchanged; all five status reports accepted by
the JS model. Handoff created a separate overlap cache with no source reread.
Measured successful batch time 1,755 ms (21,744 rows/s), excluding initial
quality scan, export and inter-command pauses; not a production benchmark.
Live PostgreSQL/SQL Server, corporate source metadata, browser acceptance
and production-scale loading remain NOT RUN.

Handoff: M05/M06/M24, ADS-01-FR-001–003/008, MS-01-AC-11/15.
Baseline 64e46f9d71ce8356b07fce8f57f523382504b731, draft PR #2.
390 Python tests PASS (+11), 13 targeted Node tests PASS (+1);
atomic rollback on progress write failure, explicit retry cap, two worker
serialization, exact incremental overlap handoff checked. Repository and
sensitive-content checks PASS for the nine candidate paths. Next: bounded
keyset streaming within a day, persistent multi-window retention,
quarantine evidence, actual approved PostgreSQL/SQL Server rehearsal and
browser acceptance. No production readiness or Release Gate change.

### Keyset pages within a batch — 29.12.2026

The existing SQLite lab batch CLI now reads process events using
(time, integer stable ID) as a composite keyset in a single read-only source
transaction. Default page size 2048, optional `--process-page-size 1..10000`
on `lab_batch` SQLite commands. No OFFSET, no fake utility ID; utility
and catalogue reads remain bounded as before. The global overflow sentinel
still blocks rows beyond the existing batch limit. No per-page persistent
checkpoint: an incomplete batch restarts as one unit. Retained rows still
accumulate within the bounded snapshot; this is not constant-memory or
multi-year streaming. SQL Server and PostgreSQL keyset query plans are
parameterized and tested, not enabled for live execution by this change.

Actual synthetic SQLite rehearsal: 36,360 process rows, 1,800 utility rows,
6 catalogue rows; direct read equality with 2048-row pages, unchanged
SHA-256 for both sources. One measured direct-read run 0.069 s full-window
versus 0.106 s paged; this is not a speed improvement or production
benchmark. Index on source time/key, data distribution, and query planner
affect page cost; no source indexes created or edited. Four separate
batches completed through existing queue CLI, 1,612 ms committed time,
checkpoint 2026-12-01; exported fixture and summary exactly equal the
prior direct-verified result. Same timestamp at page boundary and global
overflow tests PASS. Real SQL Server/PostgreSQL execution remains NOT RUN.
