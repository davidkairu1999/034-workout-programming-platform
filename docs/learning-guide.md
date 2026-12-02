# Learning guide

Personal documentation review, walkthrough and independent practice remain pending. Passing implementation checks do not establish learner mastery or a Completed milestone.

## Read in order

1. `backend/src/workouts/models.py`: bounded integers, dates, revisions and exact units.
2. `backend/src/workouts/db.py`: ownership, schema relationships, ordered entries and transaction lifecycle.
3. `backend/src/workouts/service.py`: revision checks, atomic snapshots, summaries and progress.
4. `backend/src/workouts/app.py`: routes, request boundaries and generated contracts.
5. `frontend/src/api.ts` and form/view components: response validation, decimal parsing, ordered editors and failure recovery.
6. Backend tests and `frontend/e2e/workouts.spec.ts`: distinguish arithmetic, rollback and real routine-to-session-to-history evidence.

## Predict and debug

- Compute `5 × 60.125 kg` in gram-repetitions before comparing the stored result.
- Log ten bodyweight repetitions. Explain why the repetition count rises while external volume remains zero.
- Place the same exercise in two routine blocks. Explain which IDs must differ and how progress aggregates both.
- Edit the routine's order and name after logging a session. Predict which current-template values change and which historical values must remain identical.
- Submit two edits with the same expected revision. Explain why only one should succeed.
- Filter `[2026-11-24, 2026-11-28)`. Explain why November 24 counts and November 28 does not.
- Force a write failure after inserting a session header. Trace why entries, sets and the header must roll back together.
- Interrupt a save request and distinguish preserved form input from evidence that a session was committed.

## Interview prompts

- Why is a completed session a snapshot instead of a live join to mutable routine entries?
- How do integer units avoid decimal rounding errors, and where could an overflow still occur?
- Why check the revision and create all child records in one transaction?
- What does deterministic ordering add beyond having relational IDs?
- Why should bodyweight repetitions and external-load volume be reported separately?
- What does a real browser/database test prove that a mocked component test cannot?

## Reserved independent challenge — unimplemented

Implement **routine duplication that preserves exercise ordering while allocating new identifiers**. Add the API operation, frontend controls and focused tests. Verify that the duplicate's routine and entry IDs differ, its copied labels/planned quantities/order match, later edits remain independent and a failed copy rolls back completely. Decide and document the duplicate's initial revision.

Routine duplication is deliberately absent from the delivered implementation. Do not mark this exercise or the personal learning flags complete until the learner independently implements and explains it.
