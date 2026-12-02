# Project 034 report — Workout Programming Platform

Date: **2026-12-02**. Level 4 — Full-Stack Engineering. Product label: **Tempo**.

## Delivery status

**PARTIAL — implementation and all local verification passed; source publication and matching CI verification pending.** Personal learning remains pending. The project is not Completed.

| Release evidence | State |
| --- | --- |
| Intended repository | `davidkairu1999/034-workout-programming-platform`; publication pending |
| Verified application commit | Pending |
| Matching successful workflow | Pending |
| Portfolio/index integration | Pending; tracked separately in the consolidated batch report |
| Documentation review / walkthrough / independent change | Pending |

## Implementation and architecture

React/strict TypeScript presents a categorized catalog, ordered routine editor, actual set logging, immutable history and exercise progress. FastAPI/Pydantic validates contracts; SQLite persists relational templates, snapshot entries and sets through explicit transactions. The typed frontend validates response payloads at runtime.

Integer grams make load conversion and gram-repetition aggregation exact. Bodyweight repetitions count separately with zero external volume. Shared half-open date filters keep history, summaries and progress consistent. Revision checks prevent stale routine edits and stale workout submissions. Completed snapshots preserve historical labels, ordering and quantities when current templates change.

## Verification evidence

| Area | Actual result |
| --- | --- |
| Backend tests and coverage | 94 passed; 492/511 statements (96.28%), 102/108 branches (94.44%), combined 95.96% |
| Backend quality/audit/packaging | Ruff lint/format and `pip check` passed; all 52 pins audited with zero known vulnerabilities; no-isolation source/wheel builds passed |
| Clean installed-wheel verification | Passed from isolated site-packages: real HTTP routine/session workflow, exact volume, unchanged historical snapshot after edit, stale-revision conflict and process-restart persistence |
| Frontend tests and coverage | 42 passed in four files; 285/299 statements (95.31%), 205/215 branches (95.34%), 141/151 functions (93.37%), 168/172 lines (97.67%) |
| Frontend quality/build/audit | `npm ci`, ESLint, strict TypeScript and production build passed; zero known npm vulnerabilities |
| Actual browser workflows | Eight passed in 8.7 seconds against actual HTTP/SQLite: ordered routines, exact logged sets, immutable history, filters, chart/table/API agreement, duplicate aggregation, stale revisions and recovery |
| Responsive/accessibility/screenshots | 375/768/1440px passed keyboard, zero axe violations, no document overflow or page errors; all three actual screenshots visually reviewed |
| Published source and matching CI | Pending |

No unexecuted check is claimed as passing. See [verification](verification.md) for evidence and [demonstration](demo.md) for reproducible workflows and actual screenshots. Captures show pristine seeded records before append-only browser mutations. Independent source review covered transaction/revision boundaries, exact-unit forms, repeated exercise aggregation and snapshot isolation; it is not a security certification.

## Decisions and limitations

[README](../README.md) covers setup; [architecture](architecture.md) records persistence, exact units and API decisions; [learning guide](learning-guide.md) provides source-reading order, debugging exercises and interview prompts.

- Mutable templates and immutable snapshots have separate records and identifiers.
- Repeated exercises remain distinct ordered routine blocks but aggregate in exercise progress.
- External volume is repetitions multiplied by integer grams; bodyweight volume is explicitly zero.
- Local fictional data only, with a fixed catalog, no authentication and no public backend.
- No wearable/Hevy connections, medical claims or personalized prescription; historical correction/versioning is outside scope.
- Automated verification does not establish personal mastery, security certification or full accessibility conformance.

## Pending learning and résumé evidence

The independent challenge is **routine duplication preserving order while allocating new identifiers**, including API, frontend controls and tests. It remains unimplemented. Personal documentation review, walkthrough and independent change remain pending.

Draft résumé evidence, supported by local verification: **Built a React/TypeScript and FastAPI workout platform with ordered SQLite routine templates, immutable session snapshots, revision conflict handling and exact integer-load analytics; verified it with 94 backend, 42 frontend and eight full-stack browser tests across three responsive widths.** Source release evidence is pending. Do not infer independently completed learning from the delivered implementation.
