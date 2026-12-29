# DashSpec — корпоративный SQL Server: пошаговая подготовка для локального ИИ

**Не промышленный релиз.** Задача — установить причину отказа подключения, получить согласованные метаданные двух источников, подготовить карту полей. Не запускать чтение бизнес-данных, миграции, изменения схемы или существующей BI. G0–G5 BLOCKED. Внешний ИИ не получает корпоративные реквизиты, названия, схемы или данные без разрешения.

## 0. Кто и что предоставляет

| Ответственный | Обязательные сведения (хранятся локально) |
|---|---|
| DBA | FQDN сервера, экземпляр или утверждённый TCP-порт, точные имена двух БД, доступные объекты, окно проверки |
| ИТ/ИБ | Разрешённая рабочая станция/служебная учётная запись, корпоративный CA, допустимый ODBC Driver 17/18, Python/pyodbc той же архитектуры, правила доступа и хранения |
| Владелец источника | Назначение каждого поля, тип времени, часовой пояс, устойчивый уникальный ключ, порядок поздних исправлений, отдельные значения ПО и утилит |
| Оператор | Актуальная версия DashSpec и копия конфигурации вне репозитория; разрешение DBA на каждый сетевой тест |

Запрещено: передавать пароли в чат, выводить полную строку подключения, публиковать реальные имена серверов/БД/полей в GitHub, сканировать порты/сеть, отключать TLS, открывать firewall, менять права, использовать sysadmin, выполнять DDL/DML в существующих БД. Не использовать учётную запись администратора в приложении.

## 1. Сначала понять состояние приложения

В исходниках: `python tools\pilot_diagnostics.py --help`. В проверенном установочном комплекте: `python setup.py sql-diagnose --help`. Если установленная версия не знает команду — обновить комплект через утверждённый канал, не редактировать проверенный MANIFEST вручную. В режиме `setup.py run` отчёты синтетические независимо от успешности диагностики; этап подключения данных ещё не реализован. Служебная схема enterprise SQL test adapter не является физической схемой источника. Не применять её миграции к источникам.

## 2. Конфигурация — без сети

DBA/ИТ задаёт в окружении запуска две отдельные строки (вне Git):
- DASHSPEC_PROGRAMS_ODBC
- DASHSPEC_UTILITIES_ODBC

Формат примера (условные имена, не команда с паролем):

`Driver={ODBC Driver 18 for SQL Server};Server=tcp:approved.example,1433;Database=ExamplePrograms;Encrypt=yes;TrustServerCertificate=no;Trusted_Connection=yes;ApplicationIntent=ReadOnly;`

Утверждённый порт может отличаться, 1433 здесь только демонстрационный. Для второй БД отдельная строка. Windows integrated authentication предпочтительна. Если DBA разрешил SQL authentication, секреты вводятся через утверждённое средство управления секретами, не через командную строку/чат/файл карты. Средство диагностики принимает явные Driver/Server/Database, Encrypt и TrustServerCertificate, Trusted_Connection либо UID/PWD; ограниченный набор опциональных атрибутов. DSN/FILEDSN и неоднозначные дубликаты атрибутов блокируются. Для DSN или иных механизмов требуется согласованное отдельное расширение, не пытаться обходить проверку. ApplicationIntent=ReadOnly — намерение, не замена правам SELECT. Корпоративный CA и имя сертификата проверяет ИТ, не менять доверие самостоятельно.

Команды CMD для каждого источника (заменить ExamplePrograms/ExampleUtilities на точные согласованные имена):

```cmd
python setup.py sql-diagnose --source programs --database "ExamplePrograms" --local-only
python setup.py sql-diagnose --source utilities --database "ExampleUtilities" --local-only
```

В репозитории те же параметры после `python tools\pilot_diagnostics.py`. Результат PASS/local_configuration_only = профиль и драйвер обнаружены, сеть НЕ проверена. Если NOT RUN/BLOCKED — исправить только указанную причину. Не повторять автоматически.

## 3. Проверка подключения и прав — только после разрешения DBA

```cmd
python setup.py sql-diagnose --source programs --database "ExamplePrograms" --approved
python setup.py sql-diagnose --source utilities --database "ExampleUtilities" --approved
```

Один независимый сеанс на команду, timeout 5 секунд подключения и запросов (время DNS/драйвера не гарантированно ограничено общим wall-clock). Проверяется DB_NAME, членство в привилегированных ролях и эффективные серверные/БД permissions. Никаких бизнес-строк. PASS/database_metadata_only не заменяет ACL-аудит и не означает готовность аналитики.

| Причина/стадия | Следующее действие |
|---|---|
| configuration / connection_not_configured | Уточнить окружение именно процесса Python; не печатать переменные |
| configuration / expected_database_profile_mismatch | Сверить имя целевой БД и профиль с DBA |
| tls_required / certificate_validation_required | Согласовать Encrypt=yes, TrustServerCertificate=no, CA и имя сервера |
| approved_driver_required / configured_driver_not_installed / pyodbc_or_driver_manager_unavailable | ИТ проверяет утверждённый драйвер и архитектуру Python/ODBC; не устанавливать самовольно |
| odbc_driver_or_bitness | ИТ проверяет ODBC Driver Manager и разрядность |
| network_or_server_connection / timeout | ИТ проверяет DNS, маршрут, утверждённый порт, SQL listener, firewall, экземпляр; не сканировать и не менять правила |
| tls_or_certificate | ИТ проверяет TLS, цепочку CA, срок и имя сертификата; не отключать валидацию |
| authentication | DBA/ИТ проверяет идентичность Windows/SQL authentication и доступ. Повторять только после исправления, избегать блокировки аккаунта |
| database_access / database_identity | Сверить имя базы, соответствие login/user, привилегированные роли; не подключаться к master как обход |
| server_permissions / database_permissions / object_permissions | DBA проверяет effective grants, наследование и выдаёт минимальные права |
| object_or_column_missing / column_metadata | DBA сверяет точные физические имена, видимость метаданных, тип объекта |
| sql_permission_or_statement / unclassified_driver_error | Остановиться, запросить у DBA локальную диагностику; не угадывать исправления |

Коды SQLSTATE/маркер ошибки классифицируются ограниченными эвристиками. Категория не доказывает первопричину. Полные сообщения не выводятся; если нужно, только уполномоченный оператор изучает их локально в корпоративной среде. Не выполнять автоматические повторные запросы.

## 4. Метаданные выбранного объекта (по одному объекту)

DBA сообщает точные schema и table/view, желательно утверждённое представление. Не перечислять все базы/схемы и не извлекать строки. Пример:

```cmd
python setup.py sql-diagnose --source programs --database "ExamplePrograms" --schema dbo --object ApprovedProgramsView --approved --metadata-out "N:\ПО\II\programs-metadata.local.json"
```

Аналогично для utilities. Файл новый, вне каталога установки/репозитория, с правами доступа только оператора. Вывод в консоли содержит только статус и число столбцов; файл содержит физические имена, SQL-типы, max_length в байтах (-1 для MAX), precision, scale, nullable; относится к конфиденциальным метаданным. Не отправлять в GitHub/внешний ИИ. Каталог sys.* читается только для конкретного согласованного объекта; ограничение 256 столбцов, при превышении — BLOCKED. Имена schema/object поддерживают консервативный ASCII-поднабор как текущий preflight. Если имена содержат пробелы/кириллицу, не переименовывать объекты: согласовать поддержку или представление с DBA.

## 5. Согласовать карту полей

Использовать существующий мастер Настройки → Подключения к БД → Мастер карты двух SQL Server источников, либо локальную копию pilot.example.json. Ничего не записывать в исходную БД. Не угадывать назначение по похожему названию.

| Логическое поле | Обязательно уточнить |
|---|---|
| record_id | Устойчивый уникальный идентификатор, тип/неизменяемость. Если отсутствует, остановиться и согласовать составной ключ/ревизию; не изобретать ROW_NUMBER/хеш |
| event_time | Что означает время: интервал наблюдения или начало/конец события; тип datetime(2)/offset; UTC/локальное время и DST |
| product / utility | Отображаемое ПО/утилита или идентификатор справочника; правила версий |
| user / device | Идентификаторы с согласованной политикой персональных данных; не объединять произвольные alias |
| modified_time | Если есть, время фактического изменения; без него требуется согласованное повторное окно и сверка поздних событий |

Первичный агент может иметь только пять исходных полей (user/computer/executable/time/CPU); отсутствие record_id — не разрешение придумать его. Потребуется согласование адаптера M05/M06, не менять контракт самовольно.

После проверки обеих карт:
```cmd
python setup.py preflight --mapping "N:\ПО\II\pilot.local.json" --approved
```
Обе БД должны дать PASS/metadata_only; проверяется TOP (0) с точной проекцией, не читаются строки. Не считать PASS подтверждением уникальности ключа, типов в аналитике или реальных данных.

## 6. Дальнейшие действия только после согласования владельцем и DBA

1. Сохранить протокол (дата, commit, этап, статус, категория, количество полей, решение, ответственный; без секретов и бизнес-данных).
2. Согласовать фактический контракт и readonly adapter каждой БД, UTC/типизацию, обработку NULL, стабильный cursor, поздние изменения.
3. Отдельно утвердить минимальный тест чтения на ограниченном окне, нагрузку, индексы, timeout и число одновременных запросов. Реальные выборки НЕ входят в текущую диагностику.
4. Сверить результаты с существующей BI по одинаковому периоду и фильтрам. Закупленные лицензии берутся только из утверждённого источника; присутствие процесса не означает потребление лицензии.
5. Проверить ACL, аудит, восстановление, откат, браузер и Release Gate. До этого программа остаётся в демо/стендовом режиме.

## Промпт для локального ИИ (копировать целиком)

Ты — исполнитель диагностики DashSpec в корпоративной сети, работаешь только по этому документу. Не предполагаешь структуру, имя сервера, порт, права, версию драйвера и схему. Не раскрываешь пароль и строки подключения. Не посылаешь реальные данные, метаданные или текст ошибок наружу. Не меняешь main, production, BI, DDL, DML, firewall, сертификаты или ACL; не устанавливаешь ПО без ИТ. Не отключаешь проверку TLS. Без DBA approval выполняешь только local-only. Для каждого источника отдельно выполни этап 2; после разрешения этап 3; после согласования объекта этап 4; после подтверждения владельцем этап 5. На первом BLOCKED/NOT RUN остановись для этого источника. Не повторяй автоматически, не угадывай, не обходи. Сообщи только этап, безопасную категорию ошибки, статус и конкретный запрос к ответственному. Не выводи полные сообщения драйвера. Не выполняй SELECT реальных данных. Не называй metadata PASS рабочей интеграцией. Любой новый контракт/адаптер — только после подтверждения владельца. Синтетические отчёты отдельно. Release Gate остается BLOCKED до реальной приёмки.

## Справочные материалы Microsoft

- [Configure ODBC connections](https://learn.microsoft.com/en-us/sql/connect/odbc/configure-connections)
- [Connection encryption troubleshooting](https://learn.microsoft.com/en-us/sql/connect/odbc/connection-troubleshooting)

Реальные SQL Server, Windows, корпоративный TLS и схема не испытаны в данной среде. Unit-тесты используют искусственные cursor/driver fixtures; фактическая приёмка нужна на согласованном хосте.

## HANDOFF / результаты этого пакета
Baseline aa0354e174947b63d5153e92adbbea687d40b0c8, PR #2, M01/M05/M06/M24/M25/M26. Добавлен диагностический CLI и интеграция в установщик; старый preflight сохранён. 307 Python unit/contract/fixture tests PASS (20 pilot tests), compileall PASS, локальный check без профиля вернул NOT RUN/connection_not_configured, состав изменённых файлов и heuristic sensitive scan PASS. Реальная БД, корпоративное TLS, Windows и переупакованный установочный комплект NOT RUN; Node suite не запускался (web-файлы не изменены). Никакого чтения бизнес-данных, DDL, изменения прав или Release Gate.

## Мастер двух источников / Two-source wizard (M05/M06)

В браузере откройте `web/pilot-wizard.html` (ссылка также находится рядом с
тестовым SQL-отчётом). Страница работает без сети, не принимает логины, пароли
или строку соединения. Она формирует новый приватный JSON, а также импортирует
локальный результат предыдущего шага. Хранить оба файла **вне Git**. В
установленном комплекте выполнить (подставить локальные пути):

    python setup.py sql-wizard PATH_TO_PRIVATE_PROFILE.json
    python setup.py sql-wizard PATH_TO_PRIVATE_PROFILE.json --approved --private-out PATH_TO_NEW_PRIVATE_RESULT.json

Для исходников Windows: `set PYTHONPATH=src`, затем
`python -m dashspec.pilot_wizard` с теми же параметрами. По умолчанию только
локальная проверка профиля ODBC/драйвера, сеть не используется. Вторую команду
выполнять **только после разрешения DBA на каждую указанную схему/объект**.
Результат private-out обязателен для согласованной диагностики, не перезаписывается
и не выводится в stdout. Не передавать файл наружу. Консоль содержит только
логические имена, категории причин и следующий шаг RU/EN.

Формат профиля (все имена условные):

    {
      "programs": {"database":"ExamplePrograms","schema":"dbo","object":null,"columns":{}},
      "utilities":{"database":"ExampleUtilities","schema":"dbo","object":null,"columns":{}}
    }

Пустой object: перечислить только видимые таблицы и представления указанной
согласованной схемы (максимум 256). Ненулевой object: проверить SELECT-only
разрешения, точное имя, типы, nullable и объявленные уникальные индексы
(только активные, нефильтрованные; составные ключи не превращаются в одиночные).
Метаданные ограничены 256 строками каждого каталожного запроса, превышение
блокирует шаг без усечения. Согласованные представления без видимого уникального
индекса могут иметь иной устойчивый ключ, но автоматически не принимаются.

Импортируйте private-out в мастер: выбирайте объект и предложенные физические
поля вручную. Изменение физического объекта требует нового согласования.
Повторная команда требует **новое** имя файла private-out. Сопоставление
оценивает совместимость типа, точное имя, NULL и заявленную уникальность;
совпадение имени не доказывает семантику. В частности, числовой ID приложения
не считается названием программы, время приёма не считается временем изменения,
а отсутствие record_id у утилит не исправляется искусственным ключом.
REVIEW означает только структурную ревизию, не промышленный допуск.

EN: open the local profile editor, export the profile outside Git, run the
wizard without approval for local-only checks. With explicit DBA approval, use
a new private-out file to inspect one approved schema or object per database.
Import the private result to select proposed mappings manually. No business
rows, no production connection activation, no inferred duration or time zone.
Live SQL Server and complete ACL/BI validation remain NOT RUN.

### Handoff M05/M06 — очередной кандидат

Baseline `39cb3b93a4e9560c5720167ae2dc46113f0f5917`, PR #2.
ADS-01-FR-001–008 / AC-01–06,09,10,12: подготовительная диагностика, не
приёмка адаптера. 323 Python tests PASS (8 новых wizard tests); JavaScript
syntax PASS; offline wizard with neither ODBC environment variable set:
both sources NOT RUN / connection_not_configured (expected). Chromium smoke
attempt FAILED at launch: executable unavailable in environment; tool retained
for later run, visual/runtime acceptance NOT RUN. Real SQL Server, PostgreSQL,
corporate TLS/auth, workload, actual cursor semantics, BI, ACL and UAT NOT RUN.
No production enablement, no schema/contract changes; Release Gate remains BLOCKED.


## Единый раздел настройки подключения (RU/EN)

В основном интерфейсе откройте **Настройки → Подключения к БД**.
Там находятся переключатель источника трёх основных отчётов, проверка API,
форма карты двух БД, ссылки на расширенный мастер и лабораторию, отдельный
тестовый отчёт. Эти элементы не занимают место на страницах аналитики.
Карта в форме сохраняется в памяти при переходах по настройкам, при смене языка
сохраняются даже незаполненные поля. Для следующего запуска экспортируйте
и импортируйте локальный JSON; логины, пароли и карту не сохраняйте в браузере.
При перезапуске выбирается демо — сетевых проверок и загрузок автоматически нет.
В строке состояния остаётся компактный признак текущего режима и состояние API,
не утверждение, что промышленный источник подключён.

В публичном результате CLI мастера для каждого источника есть
`responsible_role`, `action_code`, локализованный `next_step`,
`automatic_retry_allowed: false` и `production_ready: false`.
Типовые ошибки ODBC, аутентификации Windows/SQL, доступа к базе, сети,
таймаута, сертификата и физических имён получают разные действия оператора.
Неизвестные причины заменяются общей категорией, без текста драйвера.
ИИ должен выполнить только согласованные локальные проверки и передать
проблему указанной роли; не изменять сертификаты, пароли, firewall или права.

EN: Settings → Database connections centralizes controls and links. The
in-memory mapping draft survives settings navigation and language switches.
Save/load the mapping explicitly in a private JSON. Restart defaults to demo;
the public CLI summary supplies bounded reason-specific IT/DBA actions and
never permits automatic retry or production access.

### Handoff — 29.12.2026
Baseline b664ecbf4a4ba08861acb30b84e3b5433a786a37; existing DRAFT PR #2.
M24/M02, ADS-01-FR-001/008 and MS-01-AC-11/15: central connection UI,
preserved local draft, source-mode label, reason-specific IT/DBA diagnosis.
Python 348 PASS (+3); targeted Node 9 PASS (+1 mapping draft test).
Browser smoke extended for visibility and draft navigation; Chromium executable
absent locally (NOT RUN). Real authentication/SQL Server PostgreSQL,
production data, rights and Release Gate NOT RUN. No production API/schema
changes, private data, archive or main changes.

## Локальная версионируемая карта двух источников / Saved source mapping

M24/M02, кандидат, локальное хранение конфигурации. После экспорта
`pilot.local.json` из раздела **Настройки → Подключения к БД**, оператор
один раз сохраняет карту:

    python setup.py profile-save --mapping PATH_TO_PRIVATE_MAP.json --expected-revision 0
    python setup.py profile-status
    python setup.py profile-check

По умолчанию хранится в соседнем с установкой файле
`<имя_каталога_установки>-profile.sqlite`. Это локальная конфигурация,
не БД аналитических данных и не портирование production на SQLite.
Для сохранения одного профиля между разными версиями установки выберите
один утверждённый локальный путь вне Git и пакета, передавая
`--profile-store PATH_TO_PRIVATE_PROFILE.sqlite` во всех перечисленных
командах и в `setup.py check`, `setup.py run`, `preflight`, `sql-wizard`.
На Windows владелец/ИТ должен проверить ACL файла и каталога; POSIX
проверяет отсутствие доступа группы/прочих к файлу.
Не использовать общую папку с неизвестными ACL или сетевой диск
с неподтверждённой поддержкой блокировок SQLite.

- Сохраняются только физическая карта двух источников и история до 100
  ревизий. Пароли, строки ODBC, токены и разрешение на сетевую проверку
  не сохраняются. Реквизиты/ODBC задаёт оператор в окружении.
- `profile-status` проверяет локальную целостность и наличие профиля,
  отдельно показывает наличие переменных ODBC для программ и утилит.
  `profile-check` проверяет оба ODBC профиля и драйверы локально, без сети.
- При изменении карты сначала проверьте текущий номер ревизии. Например,
  `profile-save --mapping PATH_TO_UPDATED_MAP.json --expected-revision 1`.
  Совпадающая карта не создаёт дубль. При конфликте выводится
  `revision_conflict` и текущий номер; не повторять автоматически.
- Возврат к карте версии 1 из текущей версии 2:
  `profile-restore --revision 1 --expected-revision 2`. Создаётся
  новая версия 3, история не удаляется.
- При повреждении файла, неизвестном формате, нарушении ACL или
  исчерпании лимита операция блокируется. Не удалять историю и не
  исправлять файл автоматически. SHA-256 контролирует случайную
  порчу, не подлинность и не намеренную локальную модификацию.
  Новые файлы создаются исключительно; при аварии на первом создании
  незавершённый файл оставляется для проверки оператором.
- В Настройках → Подключения к БД кнопка «Проверить API» показывает
  номер сохранённой карты и отдельно наличие ODBC-конфигурации по каждому
  источнику. Не выводит имена БД/схем/полей, путь и секреты.
  Это необязательное локальное дополнение существующего health-ответа
  кандидата; production-контракты не меняются. HTTP не получает
  полномочий сохранять/редактировать/возвращать физическую карту.
- Сохранённую карту можно использовать, только после отдельного DBA
  разрешения на каждый сетевой эксперимент:

      python setup.py sql-wizard --saved-profile --approved --private-out PATH_TO_NEW_PRIVATE_REVIEW.json
      python setup.py preflight --saved-profile --approved

  Без `--approved` preflight не стартует; локальный sql-wizard не
  соединяется с сервером. Профиль не включает допуск к production.
  `setup.py run` всегда запускает демо, независимо от профиля.

### Контроль изменения физической структуры

Два локальных файла, ранее полученных командой sql-wizard с
`--private-out`, проверяются без SQL соединения:

    python setup.py profile-drift --before PATH_TO_OLD_PRIVATE_REVIEW.json --after PATH_TO_NEW_PRIVATE_REVIEW.json

Для каждого источника отдельно сравниваются точная карта/объект, наличие
столбцов, регистр имён, тип, длина, precision/scale, nullable и определения
объявленных уникальных ключей (включая порядок полей).
Структурная совместимость пересчитывается из снимков; сохранённому
флагу review не доверяем. Изменение маппированных полей, ключей либо
неполное сопоставление блокирует повторное применение карты; изменения
немаппированных полей требуют REVIEW. Если нет двух снимков — NOT RUN.
Только агрегаты и категории выходят в отчёт, без физических имён.
UNCHANGED означает отсутствие наблюдаемого структурного дрейфа, а не
проверку данных, временной семантики, прав или доступа.
Не сравнивает содержимое БД и не доказывает переносимость T-SQL на PostgreSQL.

EN: a private installer-managed local SQLite configuration store persists
complete two-source mappings, with bounded immutable revision history,
transactional compare-and-swap updates and restore-as-new-revision.
The browser only receives a redacted health annotation; no mapping values
or credentials and no HTTP writes. Saved profiles never preserve DBA approval
or enable SQL access. Compare two private metadata snapshots offline to detect
changed mapped columns/types/nullability and unique keys, independently for
each source. Structural agreement remains REVIEW, never production admission.

### Handoff — 29.12.2026
Baseline 0c5b4013ceac20482746435d899834e38d47e506, DRAFT PR #2.
M24/M02, MS-01-AC-11/15, ADS-01-FR-001/008: local profile revision
control, safe reuse, separate readiness and offline metadata drift.
362 Python tests PASS (+14); 10 targeted Node tests PASS (+1).
Local CLI smoke with a minimal temporary test manifest: save 1, update 2,
stale update BLOCKED, restore 3, independent missing-ODBC diagnostics,
unapproved preflight BLOCKED, mapped nullability change BLOCKED for one
source and UNCHANGED for the other. No archive; temporary fixture removed.
Actual local HTTP test shows dynamic saved profile status without disclosure
or production activation. Windows ACL, live PostgreSQL/SQL Server, browser
acceptance, production security and Release Gate NOT RUN.

### Офлайн сравнение локальной структуры и предварительная проверка качества
Использовать `dashspec.lab_compat` с ранее сохранённым приватным
metadata-only результатом SQL wizard и явно согласованной локальной
синтетической SQLite/PostgreSQL копией. Использовать `dashspec.lab_quality`
для ограниченной проверки полных локальных таблиц; даты, ключи, ссылки,
повторы, NULL и предварительное разбиение нагрузки по дням. Команды и
границы описаны в docs/SQL_LAB_SNAPSHOT_RU_EN.md. Не направлять эти команды
на корпоративный сервер или реальные записи; REVIEW не является
допуском ни к SQL Server, ни к загрузке. Промышленные права/схема не изменены.

## Встроенная справка — предметный указатель и подключение (RU/EN)

В Справке вкладка «А–Я» / «A–Z» теперь показывает предметный индекс
из отдельных терминов, а не повторяет названия разделов. Поиск в этой
вкладке фильтрует термины; повторно использованные термины объединяют
ссылки на подходящие статьи справа. Поиск по тексту в «Содержании»
и избранное остаются отдельными режимами; экспорт автономной HTML-справки
имеет алфавитные термины с переходами к статьям. Примеры SQL остаются
внутри статьи SQL-консоли, не образуют десятки строк в указателе.

Новая группа «Подключение к БД» содержит десять статей RU/EN:
порядок работы; исходные реквизиты; ODBC/TLS; локальная проверка;
связь и метаданные; сопоставление полей; сохранение профиля и ревизий;
preflight и проверка дрейфа; диагностика ошибок с ответственными;
локальная лаборатория и условия согласования production-чтения.
Команды в справке относятся к установленному проверенному кандидату,
примеры реквизитов условные. Справка не выполняет их, не запрашивает
секреты, не выдаёт разрешений и не открывает соединение.
Статусная строка компактнее: источник синтетических данных, день
примера, предупреждение об отсутствии промышленной БД; предварительность
дня сохранена в подсказке и самих данных.

EN: a curated, localized one-word subject index links to existing articles,
with distinct full-text search and bookmarks. The offline HTML export has
working article anchors. Ten bilingual database-connection articles document
the two-source workflow, diagnostics, mapping, revisions and safe preflight.
Help never runs a command or grants access.

Handoff M26/M13/M24/M05/M06: baseline
884f49b6ba70eecff515c9059fb2489c6d21297d, draft PR #2.
ADS-01-FR-001/008, ADS-02-FR-010, MS-01-AC-11/15.
392 Python tests PASS (+2), 82 available targeted Node tests PASS
(including eight new subject-index/guide checks and SQL help tests).
Chromium executable missing (launcher exit 127): browser rendering NOT RUN.
Real corporate SQL, PostgreSQL, Windows ACL and production integration NOT RUN.
