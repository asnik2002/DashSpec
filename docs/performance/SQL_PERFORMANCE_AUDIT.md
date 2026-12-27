# SQL Server — статический обзор производительности
Статус: BLOCKED (нет согласованного тестового SQL Server, реальной схемы/плана/источников). Никаких запросов к production, DDL или PostgreSQL зависимости.
- `enterprise_sql.py:dimension_page/_filtered_page`: параметризованные IN, date range, dirty day exclusion, generation check; filtered raw facts COUNT_BIG(DISTINCT), GROUP BY, sort/offset. Риск дорогих сортировок, memory grant, spill, deep offset. Не убирать проверку freshness и ACL ради скорости.
- `_generation_manifest/_checked_page`: revision требует согласованного состояния dirty/generation до/после страницы. Измерять отдельно roundtrips, чтения и план, не упрощать consistency без контракта.
- `catalog_page`: DISTINCT + OFFSET; проверить селективность, порядок и стабильность revision. `enterprise_http.py:make_handler`: предел страниц/ID, запрет невалидных scopes. Тесты fixture не проверяют план SQL.
- `partitioned_poll.sql` draft: clustered key (slot_day,product_id,slot_end_utc,user_id,device_id,raw_id); user index includes product/device. Для device scope оценить candidate index (slot_day,device_id,slot_end_utc) INCLUDE (product_id,user_id), только после evidence и согласования. Не создавать индекс вслепую.
- `refresh_day.sql`, `refresh_multidimensional.sql`, `write_batch.sql`: проверить cardinalities, transactional blocking, late revisions, incremental refresh. Draft не применять в production.

## Приёмка
В выделенной БД на synthetic/разрешённых данных 10k,100k,1M,5M,10M: одинаковые даты/селективность, 10 холодных/тёплых прогонов; estimated/actual rows, duration median/p95, logical reads, CPU, tempdb spills, lock waits, execution plan. Проверить product/user/device multi-selection, грязные дни, concurrency, API 400/409, ACL, export parity. Оптимизировать только измеренное; возможные keyset pagination/covering index требуют M00/M01 и проверки контракта. Ни один план/IO пока не измерен.
