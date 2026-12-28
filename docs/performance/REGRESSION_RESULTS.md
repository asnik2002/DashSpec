# Регрессионные испытания
Дата 28.12.2026. Linux, Python 3.12.16, Node v24.24.0. Fixture/test code, не production.
| Проверка | Фактический результат |
|---|---|
| Python unit/contract: PYTHONPATH=src python -m unittest discover -s tests | PASS — 275 |
| Node unit/fixture/API-model: node --test tests/*.mjs web/*.test.mjs | PASS — 508 (505 baseline + 3 новых) |
| Gantt focused tests | PASS — 51 |
| Все JS syntax: node --check для web/tests/tools | PASS — 140 JS/MJS файлов |
| Python compileall src/tests/tools | PASS |
| Exact range parity: 10k,100k,1M | PASS |
| Independent deterministic minute occupancy / touching interval boundary / cache & overlay | PASS |
| Native packed Gantt preparation: 10k,100k,1M,5M | PASS, 10M не запущен |
| Browser smoke / CSS / RU/EN / themes / console / quick date | NOT RUN — launcher exit 127, /usr/lib/chromium/chromium отсутствует |
| Live SQL migration/IO/load/API, ACL, export parity with real data | NOT RUN — нет утвержденного тестового SQL/источников |
| Browser memory/long task, repeat-open, UAT | NOT RUN |
| GitHub Actions baseline | FAIL (Foundation and Gantt); logs unavailable, cause unknown |
| Release Gate | BLOCKED G0–G5 |

В промежуточном общем Node прогоне 507/508: DOM mock не реализовывал стандартный CSSStyleDeclaration.removeProperty. Расширен mock с обычной семантикой удаления (без ослабления assertions); повторный полный прогон 508/508.
Browser harness расширен проверкой CSS selection, сохранения того же grid при выделении/сбросе и отсутствия дополнительных spans; не может быть исполнен до появления браузера. Переходы между реальными/fixture данными и конкурентность реальных источников требуют отдельной приёмки.

Independent pinned baseline 3aa3f13 → hot-path candidate: 299 Python / 544 Node PASS baseline, 299 Python / 548 Node PASS after (+4 Node); Node final duration 29.32 s (not comparative timing). All 149 JS/MJS syntax checks, Python compileall, repository and sensitive heuristic PASS. Pilot kit smoke at baseline PASS (125 files, test-only temporary output). Native prepared one-day output from up to 10M input PASS. Browser smoke launch attempted: FAIL infrastructure (Chromium launcher cannot find binary, exit 127), browser acceptance NOT RUN. SQL/live/ACL/load/restore/UAT NOT RUN; G0–G5 BLOCKED. No server-side CI PASS claimed.
