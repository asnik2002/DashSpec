# Selected-user/computer Gantt and SQL console update

## Implemented in candidate branch
- Replaced the user report's historical software-hours table with the existing POLL estimated-session Gantt, scoped to the selected user and current report period.
- When a computer is selected in the computer peak detail table, the lower detail area now renders the same Gantt scoped to that computer and current report period.
- Uses existing `buildReport` and `aggregatePollStream` session evidence; no synthetic session intervals are fabricated by the UI. The chart remains explicitly an estimate from five-minute POLL observations, not confirmed vendor process runtime or license checkout.
- Added bounded SQL query library model: up to 8 tabs, browser-local draft persistence, searchable execution history, categorized favorites, JSON import/export.
- Added SQL syntax token preview, keyboard shortcuts, error-position caret handling, execution duration/row/cache metadata in history.
- Added visual query builder for SELECT, INNER JOIN, WHERE, GROUP BY, HAVING, ORDER BY and LIMIT, with reverse parsing restricted to its documented generated subset.
- Updated SQL help in Russian and English with local-storage, keyboard and builder limitations.

## Test evidence
- Isolated local Node test suite for the query-library, query-builder and Gantt model logic: 13/13 PASS.
- These tests were run against locally reconstructed copies of the committed pure modules. This does not constitute a full repository test run.
- Added repository tests: `web/query-library.test.mjs`, `web/query-builder.test.mjs`, `web/poll-gantt.test.mjs`, `web/poll-gantt-report.test.mjs`.
- GitHub Actions candidate workflow reports failure before any job steps start (`steps=null`, `logs_url=null`); no CI test result can be claimed.
- Full Node test suite, browser/E2E acceptance, and real SQL Server integration: NOT RUN.

## Integration decision
The current `main` branch is the requirements/specification baseline and does not contain the `web/` application tree. The implementation lives on `candidate/M00-T00-T02-foundation` under PR #2. Directly copying isolated UI files into `main` would create a partial application without its dependent modules. Per `AGENTS.md`, main integration is reserved for the integrator after checks pass. Therefore this work remains in the candidate branch; main is unchanged and Release Gate remains BLOCKED.
