import pytest
from fastapi.testclient import TestClient

from workouts import create_app

ORIGIN = "http://127.0.0.1:8034"
HEADERS = {"Origin": ORIGIN, "X-Requested-With": "Project100"}


@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "workouts.sqlite3"


@pytest.fixture
def app(db_path):
    return create_app(db_path)


@pytest.fixture
def client(app):
    with TestClient(app, base_url=ORIGIN, headers=HEADERS) as connection:
        yield connection


@pytest.fixture
def routine_data():
    return {
        "name": "Fictional Foundation",
        "description": "Synthetic routine",
        "entries": [
            {"exercise_id": "squat", "planned_sets": 2, "planned_reps": 5},
            {"exercise_id": "pushup", "planned_sets": 1, "planned_reps": 8},
        ],
    }
