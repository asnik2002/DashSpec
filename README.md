# DashSpec — CAD Software Intelligence Professional Enterprise

Самостоятельная корпоративная система аналитики использования САПР, инженерного ПО и лицензий. Это проект технического задания, не готовая программа и не копия исходного DashSpec.

**Канонический репозиторий:** https://github.com/asnik2002/DashSpec  
**Локальный рабочий каталог Windows:** `N:\ПО\II\DashSpec`  
**Целевая БД:** Microsoft SQL Server (T-SQL). Версию и редакцию уточнить до начала интеграционных испытаний. Один HTML-файл не требуется.

## Начало работы

- [Общее ТЗ](docs/REQUIREMENTS.md) — обязательная часть, редакция 2.0 с дополнениями MS-01, ADS-01, ADS-02 (разделы 11–13: источники, чтение БД внешнего агента, предварительный текущий день, настраиваемые визуализации).
- [Каталог визуализаций (119 позиций)](docs/VISUALIZATION_CATALOG.md).
- [Реестр 27 модулей](docs/MODULES.md) — зависимости и параллельные потоки.
- [Индивидуальные карточки M00–M26](docs/modules/) — полная модульная часть ТЗ.
- [Шаблон задания для ИИ](docs/AI_TASK_TEMPLATE.md).
- [AGENTS.md](AGENTS.md) — обязательные правила AI-разработки.
- [Регламент репозитория](docs/REPOSITORY_POLICY.md).
- [Статус и Release Gate](docs/STATUS.md).

Документы хранятся один раз: общая часть + отдельные карточки. Не коммитить их объединённые копии или ZIP; при необходимости сформировать сводное ТЗ локально командой `python tools/build_spec.py`. Итог — в игнорируемом `artifacts/`.

## Получение исходников

В командной строке Windows (только если целевой каталог отсутствует либо пуст, N: доступен и Git разрешён):

```cmd
git clone https://github.com/asnik2002/DashSpec.git "N:\ПО\II\DashSpec"
```

Репозиторий приватный: использовать собственную разрешённую авторизацию GitHub. Если в каталоге уже есть исходники, не выполнять clone поверх них и не удалять их: проверить `git status`, `git remote -v` и сохранить изменения перед синхронизацией.

## Проверка состава Git

`python tools/check_repo.py` проверяет уже отслеживаемые файлы; `python tools/check_repo.py --staged` — содержимое индекса перед коммитом. Сначала `git add` только нужных файлов, затем проверка, затем коммит. Запуск проверки вручную пока не является серверной блокировкой.

**Текущий статус кандидата:** T00–T02 начаты, черновые контракты и тестовый фундамент; SQL-миграции и реальные интеграции не выполнены, Release Gate BLOCKED. См. [HANDOFF](docs/HANDOFF.md).

## Проверка фундамента (кандидат)

Python 3.12 и утверждённая dev-зависимость requirements-dev.txt: `python -m unittest discover -s tests -v`. Контракты не заморожены; fixture-режим не разрешён для production.

Офлайн-проверка запуска, не сервер: Linux `PYTHONPATH=src python -m dashspec --profile test`; Windows CMD: `set PYTHONPATH=src`, затем `python -m dashspec --profile test`. Production запрещён.

Проект схемы SQL Server: [sql/README.md](sql/README.md), `python tools/sql_migration_plan.py` (offline dry plan, SQL не исполняется). Источники и уточнённые поля: [ADR-002](docs/decisions/ADR-002.md).

## Автономный установочный комплект ОПЭ (кандидат)

[Инструкция](deployment/INSTALL_RU.md) · [Подготовка двух SQL Server источников](docs/PILOT_READINESS_RU.md). Собрать из зафиксированного дерева Git: `python tools/build_pilot_kit.py --output artifacts/DashSpec_OPE_candidate.zip` (каталог artifacts предварительно создать). Проверка воспроизводимости, установки и запуска: `python tools/pilot_kit_smoke.py`. Архивы не коммитить. Сервер демонстрации не активирует подключение к SQL; G0–G5 BLOCKED.

## Техническая документация ОПЭ
[Комплект Word (.doc): ТЗ, технический проект и ИБ, эксплуатация, ПМИ](docs/technical/README.md). Проект по структуре ГОСТ/ЕСПД для согласования; промышленный допуск не выдан.
