# XVII.9 — Multidimensional analytics candidate (NOT RELEASE)
Date: 2026-12-27. Scope: SQL Server approved test DB only. main and production unchanged.

## Implemented
- Additive test-only `bigdata.daily_user` and `bigdata.daily_device` SQL drafts.
- Shared refresh for programs/users/devices by dirty UTC day, single generation and transactional day lock.
- Read-only dimension pages with parameter binding, stable order, 100-row native paging and strict whitelist.
- Existing `/api/v1/enterprise/daily` can request programs/users/computers, with single-dimension ID filter; incompatible cross-dimension filters yield HTTP 400, not silent relaxation.
- Native users/computers report routes use the explicit demo/test SQL switch, show honest unavailability, cancel stale requests, preserve fixture mode, and update status.

## Semantics
- User: COUNT_BIG(*) observations, COUNT_BIG(DISTINCT product_id), COUNT_BIG(DISTINCT device_id).
- Computer: COUNT_BIG(*) observations, COUNT_BIG(DISTINCT user_id), COUNT_BIG(DISTINCT product_id).
- Programs: existing daily counts and per-slot distinct-user peak unchanged.
- Distinct counts across days are **not additive**; do not sum daily unique_users into a period unique-users value.
- Daily POLL counts are **not** license checkouts, utilization, runtime or validated sessions. Missing/dirty days are unknown, not zero.
- Exclude dirty days in read queries; the new refresh produces same-generation daily tables per day.
- Dimension names and IDs are not fabricated: only raw numeric IDs present in the test selected events.
- API authorization is an isolated loopback bearer token for test data **only**, not enterprise per-row ACL. No production enablement.

## Blocking follow-up
1. Confirm source-level ID provenance and mapping, approved scoped identity catalogs, real SQL Server instance and authorization.
2. Add coordinated migration/version guard. Existing `daily_product` can predate dimension aggregates; migrate/rebuild all historical days before exposing the new report. The current `health` checks table shapes only, **not** historical completeness.
3. Existing fixture selectors do not guarantee canonical SQL IDs. Any nonempty fixture selection is explicitly rejected in test mode; native catalogs/selector mapping pending.
4. Implement verified cross-dimension queries, server charts, generation-aware cache, incremental Gantt and forecast. Do not infer historical licenses from POLL counts.
5. Validate T-SQL scripts on isolated SQL Server, load/stress tests, browser E2E, ACL, CI, recovery and Release Gate G0–G5: NOT RUN / BLOCKED.

## Local verified checks
- Python isolated unit suite `test_enterprise_dimensions.py`: 4 PASS (fixture cursor), no live SQL.
- `python -m py_compile` modified Python modules: PASS.
- `node --check` modified standalone MJS: PASS.
- GitHub Actions, full repository suite, browser and live SQL: NOT RUN.
