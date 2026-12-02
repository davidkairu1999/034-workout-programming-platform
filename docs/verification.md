# Verification record

Date: **2026-12-02**. **Implemented — local verification and source release PASS.** The published application commit has a matching successful CI run. All fixtures are fictional, and tests use isolated local databases.

| Check | Actual result |
| --- | --- |
| pytest | 94 tests passed in 3.32 seconds |
| Backend statement coverage | 492/511 statements, 96.28% |
| Backend branch coverage | 102/108 branches, 94.44% |
| Combined backend coverage | 95.96% |
| Backend lint/format/consistency/audit | Ruff lint/format passed for 14 files; `pip check` passed; all 52 pinned packages audited with zero known vulnerabilities |
| Source/wheel builds | Passed with `python -m build --no-isolation` |
| Clean installed-wheel verification | Passed: actual HTTP routine/session workflow, exact volume, snapshot isolation, stale-revision conflict and process-restart persistence |
| Vitest | 42 tests passed in four files |
| Frontend statement coverage | 285/299 statements, 95.31% |
| Frontend branch coverage | 205/215 branches, 95.34% |
| Frontend function and line coverage | 141/151 functions, 93.37%; 168/172 lines, 97.67% |
| Frontend install/lint/typecheck/build/audit | `npm ci` installed 207 packages and audited 208; ESLint, strict TypeScript and production build passed; zero known npm vulnerabilities |
| Actual full-stack browser workflows | Eight tests passed in 8.7 seconds |
| Three-width keyboard/axe/overflow checks | Passed at 375, 768 and 1440px; zero axe violations, document overflow or page errors |
| Actual screenshots and visual review | All three actual captures visually reviewed; passed |

The [README](../README.md#verify) provides reproducible commands. Backend checks used Python 3.12.14. Coverage includes the `workouts` package and its CLI, whose 19 statements and six branches were not executed by the unit suite. The app/database/models/service modules reached 100% in the measured scope. Separate installed-wheel subprocess checks do not alter these unit-coverage counts. Raw backend coverage and audit results are `backend/coverage.json` and `backend/audit.json`.

An independent source review examined models, schema, service, routes and exact-unit forms. It confirmed that write transactions encompass revision comparison, entry replacement, snapshots and set validation; shared half-open filters; repeated exercises grouped once per session; and historical references surviving current-entry replacement. The synchronized two-client revision test uses a barrier and expects one success and one conflict. This review is not a security certification.

Fresh installed-wheel verification imported `workouts` from an isolated environment's `site-packages` outside the source tree, ran `pip check`, then exercised real HTTP routine creation and session logging. It verified exact volume, immutable completed snapshots after template edits, stale-revision 409 responses and persisted records after restarting the process. Owned server and temporary resources were cleaned.

Frontend V8 coverage scope is configured in `frontend/vite.config.ts`. Unit/component tests exercise exact decimal conversion, malformed responses and cross-field arithmetic/order validation, routine/set controls, preserved drafts, snapshots and request recovery using controlled responses. The separate browser suite exercises the actual API/database. The final browser run used the production build containing the contrast correction, response-consistency validators and catalog-to-progress focus behavior; only tests changed afterward.

## Browser execution

Playwright starts `scripts/serve_e2e.py`, which owns a disposable SQLite database and serves the production frontend through the real API at loopback port 8034. Pristine seeded screenshots run first because completed sessions are immutable and have no deletion endpoint. Subsequent tests create a separate browser routine/session, exercise ordering and exact quantities, and verify historical snapshots after template edits. Other cases cover shared half-open filtering, chart/table/API agreement, stale revisions, bodyweight zero load, validation and request recovery.

The final eight-test run passed after a muted-text contrast correction. It verified catalog search/category filtering, exact progress table values and an interactive chart point, catalog-to-progress focus, `[2026-11-24, 2026-11-28)` selection with empty squat history, and recovery from an intentionally aborted summary request. The routine workflow moved exercise blocks, logged duplicate squat entries with an additional zero-load set, rejected excess decimal precision, retained drafts after an aborted save, persisted through reload, and proved that editing template labels/order/planned repetitions left the completed session unchanged.

The custom session contained five sets, 28 repetitions and exactly 482,425 gram-repetitions. Its two squat blocks aggregated into one exercise-progress point with three sets, ten repetitions and 320,825 gram-repetitions. Separate real API checks rejected stale routine/session revisions and nonzero bodyweight load without adding history. Successful workflows use actual HTTP/SQLite; request aborts are deliberate failure cases, not replacement backends.

Each responsive screenshot test first asserted the exact seeded routine IDs `r1/r2` and session IDs `s1/s2/s3`, plus the 3-session/24-set/186-repetition/60-bodyweight-repetition/5,005,500-gram-repetition totals. Keyboard checks verified the skip link, routine-dialog focus and Escape dismissal. All three captures were visually reviewed: labels/counts are clear, and the mobile history table intentionally scrolls inside its region. Server shutdown left zero owned browser temporary directories.

| Actual capture | Dimensions |
| --- | --- |
| [Mobile](screenshots/workouts-375.png) | 375 × 4790 |
| [Tablet](screenshots/workouts-768.png) | 768 × 3454 |
| [Desktop](screenshots/workouts-1440.png) | 1440 × 2539 |

## Evidence boundaries

Coverage reports executed code, not correctness. Dependency audits concern known advisories at run time. Automated accessibility checks cover configured cases and do not establish complete conformance. No public backend deployment or security certification is claimed.

| Release evidence | State |
| --- | --- |
| Public repository and ownership | [davidkairu1999/034-workout-programming-platform](https://github.com/davidkairu1999/034-workout-programming-platform), verified public owner and `main` |
| Verified application commit | [`3d4bfe26c936644d1961eabddc620fa5e26735c7`](https://github.com/davidkairu1999/034-workout-programming-platform/commit/3d4bfe26c936644d1961eabddc620fa5e26735c7); all 56 remote file blobs matched local source/screenshots, with a clean synchronized tree |
| Matching successful CI | [Full-stack verification — run 46955795746](https://github.com/davidkairu1999/034-workout-programming-platform/actions/runs/46955795746) |
| Portfolio/index integration | At this application-release checkpoint: pending; tracked separately in the consolidated batch report |

The matching CI logs confirm 94 pytest tests (6.09 seconds), 42 Vitest tests and eight Playwright tests (17.7 seconds), clean dependency audits, package builds and installed-wheel verification. The 3.32-second backend and 8.7-second browser timings above describe separate local runs. See [release evidence](release.md) for the distinction between the verified application revision and this subsequent documentation checkpoint.

CI used Python 3.12.16; local checks used 3.12.14. The pinned HTTPX TestClient stack emits a Starlette deprecation warning recommending httpx2; tests pass, and migration remains a maintenance limitation rather than a completed change.

Personal review, walkthrough and independent routine duplication remain pending.
