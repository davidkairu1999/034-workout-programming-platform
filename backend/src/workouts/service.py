"""Ordered templates, immutable snapshots, and exact external-load arithmetic."""

import sqlite3
from datetime import UTC, datetime
from uuid import uuid4

from .db import Database
from .models import RoutineInput, RoutineUpdate, SessionInput, valid_date

SELECT_EXERCISE = """SELECT e.*,c.name AS category_name FROM exercises e
JOIN categories c ON c.id=e.category_id"""
SELECT_HEADERS = """SELECT s.*,COUNT(DISTINCT e.id) AS entry_count,
COUNT(t.id) AS set_count,COALESCE(SUM(t.reps),0) AS total_reps,
COALESCE(SUM(t.reps*t.load_grams),0) AS volume_gram_reps
FROM sessions s JOIN session_entries e ON e.session_id=s.id
JOIN session_sets t ON t.session_entry_id=e.id"""


class MissingResource(ValueError):
    pass


class Conflict(ValueError):
    pass


def now() -> str:
    return datetime.now(UTC).isoformat()


def date_filter(start: str | None, end: str | None) -> tuple[list[str], list[str]]:
    if start is not None:
        valid_date(start)
    if end is not None:
        valid_date(end)
    if start and end and start >= end:
        raise ValueError("End date must be later than start date")
    clauses, values = [], []
    for value, clause in [(start, "s.performed_on>=?"), (end, "s.performed_on<?")]:
        if value is not None:
            clauses.append(clause)
            values.append(value)
    return clauses, values


def totals(points: list[dict]) -> dict:
    return {
        "session_count": len(points),
        "set_count": sum(p["set_count"] for p in points),
        "total_reps": sum(p["total_reps"] for p in points),
        "volume_gram_reps": sum(p["volume_gram_reps"] for p in points),
    }


class Workouts:
    def __init__(self, database: Database):
        self.database = database

    def categories(self) -> list[dict]:
        with self.database.connect() as conn:
            return [
                dict(row)
                for row in conn.execute("SELECT * FROM categories ORDER BY name,id")
            ]

    @staticmethod
    def _exercise(conn: sqlite3.Connection, identifier: str) -> dict:
        row = conn.execute(SELECT_EXERCISE + " WHERE e.id=?", (identifier,)).fetchone()
        if row is None:
            raise MissingResource("Exercise does not exist")
        return dict(row)

    def exercises(self, q: str = "", category_id: str | None = None) -> list[dict]:
        with self.database.connect() as conn:
            if (
                category_id is not None
                and conn.execute(
                    "SELECT 1 FROM categories WHERE id=?", (category_id,)
                ).fetchone()
                is None
            ):
                raise MissingResource("Exercise category does not exist")
            rows = [
                dict(row)
                for row in conn.execute(SELECT_EXERCISE + " ORDER BY e.name,e.id")
            ]
        query = q.strip().casefold()
        return [
            row
            for row in rows
            if (category_id is None or row["category_id"] == category_id)
            and query in (row["name"] + " " + row["category_name"]).casefold()
        ]

    @staticmethod
    def _routine(conn: sqlite3.Connection, identifier: str) -> dict:
        row = conn.execute(
            "SELECT * FROM routines WHERE id=?", (identifier,)
        ).fetchone()
        if row is None:
            raise MissingResource("Routine does not exist")
        entries = conn.execute(
            """SELECT r.id,r.position,r.exercise_id,r.planned_sets,
            r.planned_reps,e.name AS exercise_name,e.category_id,
            c.name AS category_name,e.load_type
            FROM routine_entries r JOIN exercises e ON e.id=r.exercise_id
            JOIN categories c ON c.id=e.category_id
            WHERE r.routine_id=? ORDER BY r.position""",
            (identifier,),
        )
        return {**dict(row), "entries": [dict(entry) for entry in entries]}

    def routines(self) -> list[dict]:
        with self.database.connect() as conn:
            return [
                self._routine(conn, row["id"])
                for row in conn.execute("SELECT id FROM routines ORDER BY name,id")
            ]

    def routine(self, identifier: str) -> dict:
        with self.database.connect() as conn:
            return self._routine(conn, identifier)

    def _write_entries(
        self,
        conn: sqlite3.Connection,
        identifier: str,
        data: RoutineInput,
        seed: bool = False,
    ) -> None:
        for position, entry in enumerate(data.entries):
            self._exercise(conn, entry.exercise_id)
            entry_id = f"{identifier}e{position + 1}" if seed else str(uuid4())
            conn.execute(
                "INSERT INTO routine_entries VALUES (?,?,?,?,?,?)",
                (
                    entry_id,
                    identifier,
                    position,
                    entry.exercise_id,
                    entry.planned_sets,
                    entry.planned_reps,
                ),
            )

    def create_routine(self, data: RoutineInput) -> dict:
        with self.database.connect(write=True) as conn:
            identifier, timestamp = str(uuid4()), now()
            conn.execute(
                "INSERT INTO routines VALUES (?,?,?,?,?,?)",
                (identifier, data.name, data.description, 1, timestamp, timestamp),
            )
            self._write_entries(conn, identifier, data)
            return self._routine(conn, identifier)

    def update_routine(self, identifier: str, data: RoutineUpdate) -> dict:
        with self.database.connect(write=True) as conn:
            original = self._routine(conn, identifier)
            if original["revision"] != data.expected_revision:
                raise Conflict(
                    "Routine changed; reload the latest revision before editing"
                )
            conn.execute(
                "UPDATE routines SET name=?,description=?,revision=revision+1,"
                "updated_at=? WHERE id=?",
                (data.name, data.description, now(), identifier),
            )
            conn.execute(
                "DELETE FROM routine_entries WHERE routine_id=?", (identifier,)
            )
            self._write_entries(conn, identifier, data)
            return self._routine(conn, identifier)

    @staticmethod
    def _headers(
        conn: sqlite3.Connection,
        start: str | None = None,
        end: str | None = None,
        identifier: str | None = None,
    ) -> list[dict]:
        clauses, values = date_filter(start, end)
        if identifier is not None:
            clauses.append("s.id=?")
            values.append(identifier)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        return [
            dict(row)
            for row in conn.execute(
                SELECT_HEADERS + where + " GROUP BY s.id ORDER BY s.performed_on DESC,"
                "s.created_at DESC,s.id ASC",
                values,
            )
        ]

    def _session(self, conn: sqlite3.Connection, identifier: str) -> dict:
        headers = self._headers(conn, identifier=identifier)
        if not headers:
            raise MissingResource("Session does not exist")
        entries = []
        for row in conn.execute(
            "SELECT * FROM session_entries WHERE session_id=? ORDER BY position",
            (identifier,),
        ):
            entry = dict(row)
            entry.pop("session_id")
            sets = [
                dict(record)
                for record in conn.execute(
                    "SELECT id,position,reps,load_grams,"
                    "reps*load_grams AS volume_gram_reps FROM session_sets "
                    "WHERE session_entry_id=? ORDER BY position",
                    (entry["id"],),
                )
            ]
            entries.append(
                {
                    **entry,
                    "sets": sets,
                    "set_count": len(sets),
                    "total_reps": sum(s["reps"] for s in sets),
                    "volume_gram_reps": sum(s["volume_gram_reps"] for s in sets),
                }
            )
        return {**headers[0], "entries": entries}

    def sessions(self, start: str | None, end: str | None) -> list[dict]:
        with self.database.connect() as conn:
            return self._headers(conn, start, end)

    def session(self, identifier: str) -> dict:
        with self.database.connect() as conn:
            return self._session(conn, identifier)

    def _write_session(
        self,
        conn: sqlite3.Connection,
        data: SessionInput,
        identifier: str,
        timestamp: str,
        seed: bool = False,
    ) -> dict:
        routine = self._routine(conn, data.routine_id)
        if routine["revision"] != data.expected_routine_revision:
            raise Conflict("Routine changed; reload the latest revision before logging")
        actual = {entry.routine_entry_id: entry for entry in data.entries}
        if set(actual) != {entry["id"] for entry in routine["entries"]}:
            raise ValueError("Log exactly the current routine entries")
        conn.execute(
            "INSERT INTO sessions VALUES (?,?,?,?,?,?,?)",
            (
                identifier,
                data.routine_id,
                routine["name"],
                routine["revision"],
                data.performed_on,
                data.notes,
                timestamp,
            ),
        )
        for entry in routine["entries"]:
            entry_id = f"{identifier}e{entry['position'] + 1}" if seed else str(uuid4())
            conn.execute(
                "INSERT INTO session_entries VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (
                    entry_id,
                    identifier,
                    entry["position"],
                    entry["id"],
                    entry["exercise_id"],
                    entry["exercise_name"],
                    entry["category_id"],
                    entry["category_name"],
                    entry["load_type"],
                    entry["planned_sets"],
                    entry["planned_reps"],
                ),
            )
            for position, actual_set in enumerate(actual[entry["id"]].sets):
                if entry["load_type"] == "bodyweight" and actual_set.load_grams != 0:
                    raise ValueError("Bodyweight exercises require zero external load")
                set_id = f"{entry_id}s{position + 1}" if seed else str(uuid4())
                conn.execute(
                    "INSERT INTO session_sets VALUES (?,?,?,?,?)",
                    (
                        set_id,
                        entry_id,
                        position,
                        actual_set.reps,
                        actual_set.load_grams,
                    ),
                )
        return self._session(conn, identifier)

    def create_session(self, data: SessionInput) -> dict:
        with self.database.connect(write=True) as conn:
            return self._write_session(conn, data, str(uuid4()), now())

    @staticmethod
    def _progress(
        conn: sqlite3.Connection, identifier: str, start: str | None, end: str | None
    ) -> list[dict]:
        clauses, values = date_filter(start, end)
        clauses.append("e.exercise_id=?")
        values.append(identifier)
        return [
            dict(row)
            for row in conn.execute(
                """SELECT s.id AS session_id,s.performed_on,
            COUNT(t.id) AS set_count,SUM(t.reps) AS total_reps,
            SUM(t.reps*t.load_grams) AS volume_gram_reps,
            MAX(t.load_grams) AS max_load_grams
            FROM sessions s JOIN session_entries e ON e.session_id=s.id
            JOIN session_sets t ON t.session_entry_id=e.id WHERE """
                + " AND ".join(clauses)
                + " GROUP BY s.id ORDER BY s.performed_on ASC,s.id ASC",
                values,
            )
        ]

    def progress(self, identifier: str, start: str | None, end: str | None) -> dict:
        with self.database.connect() as conn:
            exercise = self._exercise(conn, identifier)
            points = self._progress(conn, identifier, start, end)
        return {"exercise": exercise, **totals(points), "points": points}

    def summary(self, start: str | None, end: str | None) -> dict:
        with self.database.connect() as conn:
            headers = self._headers(conn, start, end)
            exercises = [
                dict(row)
                for row in conn.execute(SELECT_EXERCISE + " ORDER BY e.name,e.id")
            ]
            summaries = [
                {
                    "exercise_id": exercise["id"],
                    "exercise_name": exercise["name"],
                    "load_type": exercise["load_type"],
                    **totals(self._progress(conn, exercise["id"], start, end)),
                }
                for exercise in exercises
            ]
        return {
            **totals(headers),
            "bodyweight_reps": sum(
                row["total_reps"]
                for row in summaries
                if row["load_type"] == "bodyweight"
            ),
            "exercises": summaries,
        }

    def seed(self) -> None:
        with self.database.connect(write=True) as conn:
            if conn.execute("SELECT 1 FROM metadata WHERE key='seeded'").fetchone():
                return
            if conn.execute("SELECT 1 FROM routines LIMIT 1").fetchone():
                raise ValueError("Seed requires an empty routine database")
            timestamp = "2026-12-01T12:00:00+00:00"
            templates = [
                (
                    "r1",
                    "Foundation A",
                    [("squat", 3, 5), ("press", 3, 8), ("pushup", 2, 10)],
                ),
                (
                    "r2",
                    "Foundation B",
                    [("hinge", 3, 6), ("row", 3, 10), ("deadbug", 2, 8)],
                ),
            ]
            for identifier, name, entries in templates:
                data = RoutineInput(
                    name=name,
                    description=(
                        "Fictional demonstration routine; not a personal prescription."
                    ),
                    entries=[
                        {
                            "exercise_id": exercise,
                            "planned_sets": sets,
                            "planned_reps": reps,
                        }
                        for exercise, sets, reps in entries
                    ],
                )
                conn.execute(
                    "INSERT INTO routines VALUES (?,?,?,?,?,?)",
                    (identifier, data.name, data.description, 1, timestamp, timestamp),
                )
                self._write_entries(conn, identifier, data, seed=True)
            for identifier, routine_id, performed_on, loads, body_reps in [
                ("s1", "r1", "2026-11-20", [60000, 20000, 0], 10),
                ("s2", "r2", "2026-11-24", [70000, 30000, 0], 8),
                ("s3", "r1", "2026-11-28", [62500, 22000, 0], 12),
            ]:
                routine = self._routine(conn, routine_id)
                entries = [
                    {
                        "routine_entry_id": entry["id"],
                        "sets": [
                            {
                                "reps": body_reps
                                if entry["load_type"] == "bodyweight"
                                else entry["planned_reps"],
                                "load_grams": loads[entry["position"]],
                            }
                            for _ in range(entry["planned_sets"])
                        ],
                    }
                    for entry in routine["entries"]
                ]
                data = SessionInput(
                    routine_id=routine_id,
                    expected_routine_revision=1,
                    performed_on=performed_on,
                    notes="Fictional completed workout.",
                    entries=entries,
                )
                self._write_session(conn, data, identifier, timestamp, seed=True)
            conn.execute("INSERT INTO metadata VALUES ('seeded','1')")
