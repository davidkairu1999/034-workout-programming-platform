# Tempo — Workout Programming Platform

Project 034 of Project 100, Level 4 — Full-Stack Engineering. A React/TypeScript and FastAPI application for fictional routine templates, completed workout snapshots and exercise progress backed by SQLite.

**Implemented — local verification and source release PASS.** The published application passed 94 backend tests, 42 frontend tests and eight real full-stack browser tests, with matching successful CI. See the [verified release checkpoint](docs/release.md). Personal documentation review, walkthrough and independent practice remain pending; the project is not Completed.

## Install and run

Use Python 3.12 and Node 24.22.3 (`.nvmrc`). Dependencies remain in project-local environments.

```sh
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-dev.txt
backend/.venv/bin/python -m pip install --no-build-isolation -e backend
cd frontend
npm ci
npm run build
cd ..
backend/.venv/bin/python -m workouts --db .data/workouts.sqlite --frontend frontend/dist --port 8034 --seed
```

Open `http://127.0.0.1:8034`. The production frontend and API share that loopback origin. The seed creates six fictional exercises, two routines and three November 2026 workouts once; restarting the same database preserves saved changes. For frontend development, keep the backend running and use `npm run dev` inside `frontend`; Vite listens on loopback port 5034 and proxies `/api`.

## Features and semantics

- Search the categorized exercise catalog and select an exercise's recorded progress.
- Create and edit routines with ordered exercise blocks, planned sets and repetitions.
- Log actual sets, repetitions and external loads, then inspect completed workout history.
- Preserve immutable historical labels, order, planned quantities and actual sets when a routine changes.
- Filter summaries, history and progress by a shared inclusive start and exclusive end date.

Loads are stored as exact integer **grams**. The UI accepts kilograms with up to three decimal places and converts the decimal text without floating-point rounding. Load means total external mass, including both dumbbells where applicable. Volume is `repetitions × external load`, stored in gram-repetitions. Bodyweight exercises require zero external load: their repetitions count, while their external-load volume is zero. This quantity is descriptive arithmetic, not total physiological workload.

Routine revisions prevent silent stale edits and stale workout submissions. Completed sessions are immutable. Routine duplication is deliberately unimplemented and reserved for independent practice.

All records are fictional. There is no health-data integration, wearable/Hevy connection, medical claim or personalized prescription. The educational API has no authentication and must remain local; no paid service or public Python deployment is needed.

## Verify

```sh
cd backend
.venv/bin/ruff check --config pyproject.toml . ../scripts
.venv/bin/ruff format --config pyproject.toml --check . ../scripts
.venv/bin/pytest --cov=workouts --cov-branch --cov-report=term-missing --cov-report=json
.venv/bin/python -m pip check
.venv/bin/pip-audit --disable-pip --no-deps -r requirements-dev.txt
.venv/bin/python -m build --no-isolation
cd ..
backend/.venv/bin/python scripts/verify_wheel.py
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
PLAYWRIGHT_BROWSERS_PATH=../.qa/browsers npx playwright install chromium
npm run test:e2e
npm audit
```

Playwright owns an isolated real backend and SQLite database at port 8034; leave that port free. Seed screenshots run before tests append immutable workout records. CI installs Chromium's required system dependencies. Installed-wheel checks use a fresh environment and actual HTTP.

See [architecture](docs/architecture.md), [verification](docs/verification.md), [demonstration](docs/demo.md), [learning guide](docs/learning-guide.md) and [project report](docs/project-report.md). Local generated API references are `/docs` and `/openapi.json`.
