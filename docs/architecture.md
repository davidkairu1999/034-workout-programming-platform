# Architecture

The production React frontend and FastAPI backend share a loopback origin. A typed API client validates response JSON at runtime; Pydantic validates request and response contracts. An application factory configures an owned, independently versioned SQLite database. There are no runtime dependencies on other Project 100 repositories.

```mermaid
flowchart LR
  UI[Routine editor and workout log] --> Client[Typed client and runtime validation]
  Client --> API[FastAPI and Pydantic]
  API --> Service[Revision checks and snapshot transactions]
  Service --> DB[SQLite templates, session snapshots and ordered sets]
```

## Persistence and lifecycle

The backend separates validated models, schema/connection ownership, domain operations, HTTP routes and the loopback CLI. Relational records represent categories, exercises, routines, ordered routine entries, completed sessions, ordered snapshot entries and actual sets. Metadata records database ownership and one-time seed state. Foreign keys and constraints complement request validation.

Creating or replacing a routine writes its ordered entries atomically. Positions are zero-based and stable within each saved version; duplicate exercises are distinct blocks with separate entry IDs. Updating a routine requires `expected_revision`, replaces entries with new identifiers and increments the revision. A stale edit returns 409.

Logging a session requires the current routine revision and the exact current set of routine entry IDs. The backend reads the revision, validates the entry set and creates the complete session inside one write transaction. It preserves routine order and posted set order. History stores a snapshot of routine/exercise labels and planned quantities alongside actual sets, so later routine edits cannot change completed workouts. No update/delete session endpoint exists.

Parameterized SQL, explicit rollback and reliable connection closure protect writes. Startup checks database ownership/version/schema and rejects unsafe symlink/hardlink/sidecar paths or foreign files before write-capable access. These safeguards assume a local single-operator environment, not a hostile filesystem owner.

## Exact quantities and consistent populations

Actual repetitions are integers from 1 to 1,000 per set. External load is an integer from 0 to 1,000,000 grams. Planned sets are 1–12 and planned repetitions 1–100; a routine has 1–12 entries, and each logged entry has 1–50 actual sets. Booleans, fractional integers and out-of-range values are invalid.

The frontend converts a kilogram decimal string with at most three fractional digits into integer grams. All persisted and aggregated volumes use integer gram-repetitions: `sum(reps × load_grams)`. Bodyweight entries require zero load; repetitions remain visible, and external volume is explicitly zero. Zero-load external sets also retain their repetitions. Load denotes total external mass, including both dumbbells. Display conversions do not change stored totals.

History, summary and exercise progress share `start <= performed_on < end`. Progress is chronological by date and ID, and repeated blocks of the same exercise aggregate into one point per session. The summary includes all six catalog exercises, including zeros. No inferred body mass, estimated exertion or prescription is added.

## HTTP contract

| Method and route | Purpose |
| --- | --- |
| `GET /api/health` | Application/schema health |
| `GET /api/categories` | Fixed exercise categories |
| `GET /api/exercises?q=...&category_id=...` | Search/filter the six-exercise catalog |
| `GET /api/routines` / `POST /api/routines` | List/create ordered routine templates |
| `GET /api/routines/{id}` / `PUT /api/routines/{id}` | Read/edit with optimistic revision check |
| `GET /api/sessions` / `POST /api/sessions` | Filtered headers / atomic immutable session creation |
| `GET /api/sessions/{id}` | Historical snapshot and ordered actual sets |
| `GET /api/summary` | Date-filtered totals and exercise breakdown |
| `GET /api/exercises/{id}/progress` | Date-filtered chronological exercise points |

Generated `/openapi.json` is the precise contract; `/docs` renders a local reference without external scripts. Mutations require an exact allowed Origin and `X-Requested-With: Project100`, with JSON bodies. Host checks reject rebinding destinations; unrestricted CORS is not enabled.

## UI and limits

The interface uses labelled forms, ordered controls, native dialogs, chart alternatives and semantic tables. Loading, validation, empty and retry states are explicit; failed mutations retain input. Position-based labels distinguish duplicate exercise blocks. Runtime validators prevent malformed data from entering typed state.

This is a small local educational application with synthetic records, a fixed catalog and no authentication or public backend. Immutable sessions cannot be corrected through the UI; retention/versioned corrections would require a separate design. Concurrent routine edits use explicit revisions. There are no health integrations, routine duplication, personalized programs or medical claims. Automated checks do not establish personal mastery, security certification or complete accessibility conformance.
