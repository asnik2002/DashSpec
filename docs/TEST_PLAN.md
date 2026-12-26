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
