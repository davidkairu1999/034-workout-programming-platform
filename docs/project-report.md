# Project 034 report — Workout Programming Platform

Date: **2026-12-02**. Level 4 — Full-Stack Engineering. Product label: **Tempo**.

## Delivery status

**Implemented — PASS for implementation, local verification and source publication with matching CI.** Personal learning remains pending. The project is not Completed.

| Release evidence | State |
| --- | --- |
| Public repository | [davidkairu1999/034-workout-programming-platform](https://github.com/davidkairu1999/034-workout-programming-platform) |
| Verified application commit | [`3d4bfe26c936644d1961eabddc620fa5e26735c7`](https://github.com/davidkairu1999/034-workout-programming-platform/commit/3d4bfe26c936644d1961eabddc620fa5e26735c7) |
| Matching successful workflow | [Full-stack verification — run 46955795746](https://github.com/davidkairu1999/034-workout-programming-platform/actions/runs/46955795746) |
| Portfolio/index integration | At this application-release checkpoint: pending; tracked separately in the consolidated batch report |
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
| Published source and matching CI | Passed at the verified application commit; all 56 remote file blobs matched, clean synchronized tree, successful CI logs confirm 94 backend / 42 frontend / eight browser tests and audits/package checks |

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

Résumé evidence, supported by verified implementation and publication: **Built and published a React/TypeScript and FastAPI workout platform with ordered SQLite routine templates, immutable session snapshots, revision conflict handling and exact integer-load analytics; verified it with 94 backend, 42 frontend and eight full-stack browser tests across three responsive widths and successful CI.** Do not infer independently completed learning from the delivered implementation.

The [release checkpoint](release.md) records the immutable application revision. The final documentation-checkpoint SHA and subsequent shared integration evidence belong in the consolidated batch report after their own verification.
