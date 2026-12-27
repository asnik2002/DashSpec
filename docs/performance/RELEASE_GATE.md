# Performance Release Gate
Команда: `python tools/release_gate.py docs/RELEASE_GATE.json`; фактический результат: G0–G5 BLOCKED (exit 1, ожидаемое fail-closed поведение).
Не изменены существующие evidence JSON, release criteria, main, production, SQL DDL, контракты и права. Unit/fixture PASS не авторизует release. GitHub Actions baseline failure, причина неизвестна (лог BlobNotFound); новый CI — отдельная проверка.
До интеграции: полный diff, сверка HEAD/конфликтов PR #2, ревью результатов, реальный браузер. До релиза: SQL/source access, migrations, security, real integration, late revision, ACL/export, SQL load, restore/upgrade, UAT, operations, production/rollback approvals — по действующему gate. Автоматическое слияние запрещено.
