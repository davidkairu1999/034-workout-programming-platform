import copy
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from workouts import create_app
from workouts.models import SessionInput

from .conftest import HEADERS, ORIGIN


def routine(client, data):
    response = client.post("/api/routines", json=data)
    assert response.status_code == 201, response.text
    return response.json()


def session_input(template, **changes):
    return {
        "routine_id": template["id"],
        "expected_routine_revision": template["revision"],
        "performed_on": "2026-11-20",
        "notes": "Synthetic completed session",
        "entries": [
            {
                "routine_entry_id": entry["id"],
                "sets": [
                    {
                        "reps": entry["planned_reps"],
                        "load_grams": 0 if entry["load_type"] == "bodyweight" else 1000,
                    }
                    for _ in range(entry["planned_sets"])
                ],
            }
            for entry in template["entries"]
        ],
        **changes,
    }


def log(client, data):
    response = client.post("/api/sessions", json=data)
    assert response.status_code == 201, response.text
    return response.json()


def test_catalog_health_docs_and_empty_state(client):
    assert client.get("/api/health").json() == {
        "status": "ok",
        "application": "project100-workouts",
        "schema_version": 1,
    }
    assert len(client.get("/api/categories").json()) == 3
    assert len(client.get("/api/exercises").json()) == 6
    assert client.get("/api/exercises?q=SQUAT").json()[0]["id"] == "squat"
    assert len(client.get("/api/exercises?category_id=upper").json()) == 3
    assert client.get("/api/exercises?q=missing").json() == []
    assert client.get("/api/exercises?category_id=missing").status_code == 404
    assert client.get("/api/exercises?q=" + "x" * 201).status_code == 422
    assert (
        client.get("/api/routines").json() == client.get("/api/sessions").json() == []
    )
    summary = client.get("/api/summary").json()
    assert (
        summary["session_count"]
        == summary["total_reps"]
        == summary["volume_gram_reps"]
        == 0
    )
    assert len(summary["exercises"]) == 6
    progress = client.get("/api/exercises/squat/progress").json()
    assert progress["points"] == [] and progress["volume_gram_reps"] == 0
    assert "/api/sessions" in client.get("/openapi.json").json()["paths"]
    assert "OpenAPI JSON" in client.get("/docs").text


def test_ordered_routine_session_sets_and_exact_volume(client, routine_data):
    template = routine(client, routine_data)
    assert [e["position"] for e in template["entries"]] == [0, 1]
    assert [e["exercise_id"] for e in template["entries"]] == ["squat", "pushup"]
    payload = session_input(template)
    payload["entries"][0]["sets"] = [
        {"reps": 5, "load_grams": 2000},
        {"reps": 3, "load_grams": 1500},
    ]
    payload["entries"].reverse()
    session = log(client, payload)
    assert [e["exercise_id"] for e in session["entries"]] == ["squat", "pushup"]
    assert [
        (s["position"], s["reps"], s["load_grams"])
        for s in session["entries"][0]["sets"]
    ] == [(0, 5, 2000), (1, 3, 1500)]
    assert (
        session["entry_count"],
        session["set_count"],
        session["total_reps"],
        session["volume_gram_reps"],
    ) == (2, 3, 16, 14500)
    assert session["entries"][1]["volume_gram_reps"] == 0
    assert session["entries"][1]["total_reps"] == 8
    assert sum(e["volume_gram_reps"] for e in session["entries"]) == 14500
    assert client.get(f"/api/sessions/{session['id']}").json() == session


def test_snapshot_isolation_revision_and_persistence(client, routine_data, db_path):
    template = routine(client, routine_data)
    payload = session_input(template)
    session = log(client, payload)
    update = {
        "name": "Changed Template",
        "description": "New description",
        "expected_revision": 1,
        "entries": [{"exercise_id": "press", "planned_sets": 1, "planned_reps": 3}],
    }
    revised = client.put(f"/api/routines/{template['id']}", json=update).json()
    assert revised["revision"] == 2
    assert revised["created_at"] == template["created_at"]
    assert set(e["id"] for e in revised["entries"]).isdisjoint(
        e["id"] for e in template["entries"]
    )
    assert client.get(f"/api/sessions/{session['id']}").json() == session
    assert client.put(f"/api/routines/{template['id']}", json=update).status_code == 409
    assert client.post("/api/sessions", json=payload).status_code == 409
    assert (
        client.post(
            "/api/sessions", json={**payload, "expected_routine_revision": 2}
        ).status_code
        == 422
    )
    with TestClient(create_app(db_path), base_url=ORIGIN, headers=HEADERS) as reopened:
        assert reopened.get(f"/api/sessions/{session['id']}").json() == session
        assert reopened.get(f"/api/routines/{template['id']}").json() == revised
        assert reopened.get("/api/summary").json()["session_count"] == 1
    assert client.put(f"/api/sessions/{session['id']}", json={}).status_code == 405
    assert client.delete(f"/api/sessions/{session['id']}").status_code == 405


def test_repeated_exercise_blocks_count_distinct_sessions(client):
    data = {
        "name": "Repeated Blocks",
        "entries": [
            {"exercise_id": "squat", "planned_sets": 1, "planned_reps": 5},
            {"exercise_id": "squat", "planned_sets": 2, "planned_reps": 3},
        ],
    }
    template = routine(client, data)
    assert template["entries"][0]["id"] != template["entries"][1]["id"]
    session = log(client, session_input(template))
    progress = client.get("/api/exercises/squat/progress").json()
    assert (
        progress["session_count"],
        progress["set_count"],
        progress["total_reps"],
        progress["volume_gram_reps"],
    ) == (1, 3, 11, 11000)
    assert (
        len(progress["points"]) == 1
        and progress["points"][0]["session_id"] == session["id"]
    )
    row = next(
        e
        for e in client.get("/api/summary").json()["exercises"]
        if e["exercise_id"] == "squat"
    )
    assert row["session_count"] == 1 and row["set_count"] == 3


@pytest.mark.parametrize(
    "field,value",
    [
        ("name", "  "),
        ("name", "x" * 121),
        ("name", True),
        ("description", "x" * 501),
        ("description", 12),
        ("entries", []),
    ],
)
def test_invalid_routine_fields(client, routine_data, field, value):
    assert (
        client.post("/api/routines", json={**routine_data, field: value}).status_code
        == 422
    )
    assert client.get("/api/routines").json() == []


@pytest.mark.parametrize(
    "field,value",
    [
        ("planned_sets", True),
        ("planned_sets", 2.0),
        ("planned_sets", "2"),
        ("planned_sets", 0),
        ("planned_sets", 13),
        ("planned_reps", False),
        ("planned_reps", 1.2),
        ("planned_reps", "5"),
        ("planned_reps", 0),
        ("planned_reps", 101),
        ("exercise_id", True),
    ],
)
def test_invalid_planned_quantities(client, routine_data, field, value):
    routine_data["entries"][0][field] = value
    assert client.post("/api/routines", json=routine_data).status_code == 422
    assert client.get("/api/routines").json() == []


def test_routine_bounds_and_foreign_exercise_rollback(client, routine_data):
    assert (
        client.post(
            "/api/routines",
            json={**routine_data, "entries": routine_data["entries"] * 7},
        ).status_code
        == 422
    )
    invalid = copy.deepcopy(routine_data)
    invalid["entries"][-1]["exercise_id"] = "missing"
    assert client.post("/api/routines", json=invalid).status_code == 404
    assert client.get("/api/routines").json() == []
    template = routine(client, routine_data)
    assert (
        client.put(
            f"/api/routines/{template['id']}",
            json={**invalid, "name": "Must roll back", "expected_revision": 1},
        ).status_code
        == 404
    )
    assert client.get(f"/api/routines/{template['id']}").json() == template


@pytest.mark.parametrize(
    "field,value",
    [
        ("reps", True),
        ("reps", 1.0),
        ("reps", "1"),
        ("reps", 0),
        ("reps", 1001),
        ("load_grams", True),
        ("load_grams", 1.5),
        ("load_grams", 1000.0),
        ("load_grams", "1000"),
        ("load_grams", -1),
        ("load_grams", 1000001),
    ],
)
def test_invalid_actual_quantities(client, routine_data, field, value):
    template = routine(client, routine_data)
    payload = session_input(template)
    payload["entries"][0]["sets"][0][field] = value
    assert client.post("/api/sessions", json=payload).status_code == 422
    assert client.get("/api/sessions").json() == []


@pytest.mark.parametrize(
    "field,value",
    [
        ("performed_on", "2026-02-29"),
        ("performed_on", "20261120"),
        ("performed_on", "2026-1-01"),
        ("performed_on", True),
        ("notes", "x" * 1001),
        ("notes", False),
        ("expected_routine_revision", True),
        ("expected_routine_revision", 1.0),
        ("expected_routine_revision", "1"),
        ("expected_routine_revision", 0),
        ("entries", []),
    ],
)
def test_invalid_session_fields(client, routine_data, field, value):
    template = routine(client, routine_data)
    assert (
        client.post(
            "/api/sessions", json={**session_input(template), field: value}
        ).status_code
        == 422
    )


def test_missing_duplicate_foreign_entries_and_set_bounds(client, routine_data):
    template = routine(client, routine_data)
    payload = session_input(template)
    variants = []
    missing = copy.deepcopy(payload)
    missing["entries"].pop()
    variants.append(missing)
    duplicate = copy.deepcopy(payload)
    duplicate["entries"][1] = duplicate["entries"][0]
    variants.append(duplicate)
    foreign = copy.deepcopy(payload)
    foreign["entries"][0]["routine_entry_id"] = "unknown"
    variants.append(foreign)
    empty = copy.deepcopy(payload)
    empty["entries"][0]["sets"] = []
    variants.append(empty)
    many = copy.deepcopy(payload)
    many["entries"][0]["sets"] = [{"reps": 1, "load_grams": 0}] * 51
    variants.append(many)
    for variant in variants:
        assert client.post("/api/sessions", json=variant).status_code == 422
    assert client.get("/api/sessions").json() == []


def test_bodyweight_load_rejection_rolls_back_partial_session(
    client, routine_data, app
):
    template = routine(client, routine_data)
    payload = session_input(template)
    payload["entries"][1]["sets"][0]["load_grams"] = 1
    assert client.post("/api/sessions", json=payload).status_code == 422
    with app.state.workouts.database.connect() as conn:
        for table in ["sessions", "session_entries", "session_sets"]:
            assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0


def test_seed_totals_half_open_dates_and_chronological_progress(client, app):
    app.state.workouts.seed()
    summary = client.get("/api/summary").json()
    assert (
        summary["session_count"],
        summary["set_count"],
        summary["total_reps"],
        summary["bodyweight_reps"],
        summary["volume_gram_reps"],
    ) == (3, 24, 186, 60, 5005500)
    assert (
        sum(e["volume_gram_reps"] for e in summary["exercises"])
        == summary["volume_gram_reps"]
    )
    assert [s["id"] for s in client.get("/api/sessions").json()] == ["s3", "s2", "s1"]
    progress = client.get("/api/exercises/squat/progress").json()
    assert [p["session_id"] for p in progress["points"]] == ["s1", "s3"]
    assert [p["max_load_grams"] for p in progress["points"]] == [60000, 62500]
    params = {"start": "2026-11-24", "end": "2026-11-28"}
    filtered = client.get("/api/summary", params=params).json()
    assert filtered["session_count"] == 1 and filtered["volume_gram_reps"] == 2160000
    assert [s["id"] for s in client.get("/api/sessions", params=params).json()] == [
        "s2"
    ]
    assert (
        client.get("/api/exercises/squat/progress", params=params).json()["points"]
        == []
    )
    assert client.get("/api/summary?end=2026-11-20").json()["session_count"] == 0
    assert client.get("/api/summary?start=2026-11-28").json()["session_count"] == 1
    assert client.get("/api/exercises/pushup/progress").json()["volume_gram_reps"] == 0


@pytest.mark.parametrize(
    "params",
    [
        {"start": "bad"},
        {"end": "2026-02-30"},
        {"start": "2026-11-20", "end": "2026-11-20"},
        {"start": "2026-11-21", "end": "2026-11-20"},
    ],
)
def test_consistent_filter_validation(client, params):
    for path in ["/api/summary", "/api/sessions", "/api/exercises/squat/progress"]:
        assert client.get(path, params=params).status_code == 422


def test_missing_resources_and_invalid_revision(client, routine_data):
    for path in [
        "/api/routines/missing",
        "/api/sessions/missing",
        "/api/exercises/missing/progress",
    ]:
        assert client.get(path).status_code == 404
    assert (
        client.put(
            "/api/routines/missing", json={**routine_data, "expected_revision": 1}
        ).status_code
        == 404
    )
    template = routine(client, routine_data)
    assert (
        client.post(
            "/api/sessions", json={**session_input(template), "routine_id": "missing"}
        ).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/routines/{template['id']}",
            json={**routine_data, "expected_revision": True},
        ).status_code
        == 422
    )


def test_set_insert_failure_rolls_back_all_snapshot_tables(client, routine_data, app):
    template = routine(client, routine_data)
    with app.state.workouts.database.connect(write=True) as conn:
        conn.execute(
            "CREATE TRIGGER fail_set BEFORE INSERT ON session_sets "
            "BEGIN SELECT RAISE(ABORT,'injected failure'); END"
        )
    with pytest.raises(sqlite3.IntegrityError):
        app.state.workouts.create_session(SessionInput(**session_input(template)))
    with app.state.workouts.database.connect() as conn:
        for table in ["sessions", "session_entries", "session_sets"]:
            assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0


def test_bodyweight_and_position_constraints(client, app):
    app.state.workouts.seed()
    original = client.get("/api/sessions/s1").json()
    statements = [
        "UPDATE session_sets SET load_grams=1000 WHERE id='s1e3s1'",
        "UPDATE session_sets SET position=0 WHERE id='s1e1s2'",
        "UPDATE session_entries SET position=0 WHERE id='s1e2'",
        "UPDATE session_sets SET session_entry_id='missing' WHERE id='s1e1s1'",
        "INSERT INTO session_sets VALUES ('extra','s1e3',2,2,1)",
        "UPDATE session_sets SET reps=1.5 WHERE id='s1e1s1'",
    ]
    for statement in statements:
        with (
            pytest.raises(sqlite3.IntegrityError),
            app.state.workouts.database.connect(write=True) as conn,
        ):
            conn.execute(statement)
        assert client.get("/api/sessions/s1").json() == original


def test_concurrent_template_updates_allow_one_revision(client, routine_data, app):
    template = routine(client, routine_data)
    ready = Barrier(2)

    def update(name):
        with TestClient(app, base_url=ORIGIN, headers=HEADERS) as connection:
            ready.wait(timeout=5)
            return connection.put(
                f"/api/routines/{template['id']}",
                json={**routine_data, "name": name, "expected_revision": 1},
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(update, ["Change One", "Change Two"])) == [200, 409]
    assert client.get(f"/api/routines/{template['id']}").json()["revision"] == 2


def test_seed_idempotence_preserves_edited_template(client, app):
    app.state.workouts.seed()
    original = client.get("/api/sessions/s1").json()
    data = {
        "name": "Edited Seed Routine",
        "entries": [{"exercise_id": "row", "planned_sets": 1, "planned_reps": 1}],
        "expected_revision": 1,
    }
    assert client.put("/api/routines/r1", json=data).status_code == 200
    app.state.workouts.seed()
    assert client.get("/api/routines/r1").json()["name"] == "Edited Seed Routine"
    assert client.get("/api/sessions/s1").json() == original


def test_seed_rejects_existing_routines(client, routine_data, app):
    routine(client, routine_data)
    with pytest.raises(ValueError, match="empty"):
        app.state.workouts.seed()


def test_seed_failure_rolls_back_every_mutation(client, app):
    with app.state.workouts.database.connect(write=True) as conn:
        conn.execute(
            "CREATE TRIGGER fail_set BEFORE INSERT ON session_sets "
            "BEGIN SELECT RAISE(ABORT,'injected failure'); END"
        )
    with pytest.raises(sqlite3.IntegrityError):
        app.state.workouts.seed()
    assert client.get("/api/routines").json() == []
    assert client.get("/api/sessions").json() == []
    assert len(client.get("/api/exercises").json()) == 6
