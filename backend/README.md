# Workout Programming API

Python 3.12 and FastAPI serve an owned SQLite database of fictional routines and
completed session snapshots. No personal training recommendations are provided.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -e . -r requirements-dev.txt
.venv/bin/python -m workouts --db .data/workouts.sqlite3 --port 8034 --seed --frontend ../frontend/dist
```

Open http://127.0.0.1:8034. Generated API documentation is at `/docs` and
OpenAPI JSON at `/openapi.json`. Mutations require an allowed `Origin` and
`X-Requested-With: Project100`. See the repository README/docs for full setup,
exact load semantics, snapshot architecture and verification.
