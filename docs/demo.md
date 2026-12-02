# Local demonstration

Tempo uses a real local FastAPI API and SQLite database. All exercises, routines and workout records are fictional; there is no health-data connection or personalized prescription.

## Start and inspect

Follow the [README installation](../README.md#install-and-run), then run:

```sh
backend/.venv/bin/python -m workouts --db .data/workouts.sqlite --frontend frontend/dist --port 8034 --seed
```

Open `http://127.0.0.1:8034`. The default interval is November 1 inclusive to December 1 exclusive, 2026. The catalog contains Back Squat, Romanian Deadlift, Dumbbell Press, Cable Row, Push-up and Dead Bug across three categories. The two templates are Foundation A and Foundation B. Three seeded workouts contain **24 sets, 186 repetitions, 60 bodyweight repetitions and 5,005,500 gram-repetitions** of external volume.

## Reproducible walkthrough

1. Search/filter the catalog, then inspect Foundation A's ordered squat, press and push-up blocks.
2. Select Back Squat progress. The November 20 and 28 sessions have maximum loads of 60 and 62.5 kg, respectively; inspect the exact data table.
3. Set `[2026-11-24, 2026-11-28)`. Only Foundation B's November 24 workout counts: eight sets, 64 repetitions and 2,160,000 gram-repetitions.
4. Create a fictional routine with ordered exercise blocks. Move a block and change planned sets/repetitions before saving.
5. Log a workout with actual sets and kilogram loads. Bodyweight fields remain zero; zero-load external sets retain repetitions without adding external volume.
6. Open the saved details, reload, and inspect history. Edit the routine's name/order/planned quantities; reopen the old workout to verify its snapshot is unchanged.
7. Use fictional data only. Routine duplication remains an independent unimplemented exercise.

The eight-test production browser suite passed these workflows against the real API/database, including exact units, duplicate exercise aggregation, history unchanged by routine edits, validation, request recovery and three responsive widths. The separate installed-wheel check also proved persistence after a process restart. See [verification](verification.md) for measured scope. The application is **Implemented**, with source publication and matching CI verified in the [release checkpoint](release.md). At that application-release checkpoint, portfolio/index integration was pending and tracked separately in the consolidated batch report; personal learning remains pending.

## Screenshots

All three actual captures were visually reviewed and passed. They were captured before append-only mutation tests, after asserting the exact two seeded routines and three completed workouts; each shows the six-exercise catalog and original totals. The mobile history table deliberately scrolls inside its own region without document overflow.

- [Mobile, 375px](screenshots/workouts-375.png)
- [Tablet, 768px](screenshots/workouts-768.png)
- [Desktop, 1440px](screenshots/workouts-1440.png)

![Tempo desktop with exact training totals, exercise progress, routine templates, catalog and completed history](screenshots/workouts-1440.png)

## Limits

External volume is an exact arithmetic measure, not total physiological workload. The app has no authentication, public deployment, wearable integration, medical claim or personalized programming. Completed sessions are immutable and cannot be edited/deleted through the UI.
