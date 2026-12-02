"""Connection ownership, schema validation, and transactional SQLite access."""

import os
import sqlite3
import stat
from collections.abc import Iterator
from contextlib import closing, contextmanager
from pathlib import Path

APPLICATION_ID = 0x50313034
SCHEMA_VERSION = 1
OWNER = "project100-workouts"
CATEGORIES = [("lower", "Lower body"), ("upper", "Upper body"), ("core", "Core")]
EXERCISES = [
    ("squat", "Back Squat", "lower", "external"),
    ("hinge", "Romanian Deadlift", "lower", "external"),
    ("press", "Dumbbell Press", "upper", "external"),
    ("row", "Cable Row", "upper", "external"),
    ("pushup", "Push-up", "upper", "bodyweight"),
    ("deadbug", "Dead Bug", "core", "bodyweight"),
]
SCHEMA = [
    "CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE categories (id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE)",
    """CREATE TABLE exercises (id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,
        category_id TEXT NOT NULL REFERENCES categories(id),
        load_type TEXT NOT NULL CHECK(load_type IN ('external','bodyweight')))""",
    """CREATE TABLE routines (id TEXT PRIMARY KEY,
        name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
        description TEXT NOT NULL CHECK(length(description)<=500),
        revision INTEGER NOT NULL CHECK(revision>=1),
        created_at TEXT NOT NULL,updated_at TEXT NOT NULL)""",
    """CREATE TABLE routine_entries (id TEXT PRIMARY KEY,
        routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 11),
        exercise_id TEXT NOT NULL REFERENCES exercises(id),
        planned_sets INTEGER NOT NULL CHECK(typeof(planned_sets)='integer'
            AND planned_sets BETWEEN 1 AND 12),
        planned_reps INTEGER NOT NULL CHECK(typeof(planned_reps)='integer'
            AND planned_reps BETWEEN 1 AND 100), UNIQUE(routine_id,position))""",
    """CREATE TABLE sessions (id TEXT PRIMARY KEY,
        routine_id TEXT NOT NULL REFERENCES routines(id),routine_name TEXT NOT NULL,
        routine_revision INTEGER NOT NULL CHECK(routine_revision>=1),
        performed_on TEXT NOT NULL CHECK(length(performed_on)=10),
        notes TEXT NOT NULL CHECK(length(notes)<=1000),created_at TEXT NOT NULL)""",
    "CREATE INDEX sessions_date ON sessions(performed_on,id)",
    """CREATE TABLE session_entries (id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 11),
        routine_entry_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL REFERENCES exercises(id),exercise_name TEXT NOT NULL,
        category_id TEXT NOT NULL REFERENCES categories(id),category_name TEXT NOT NULL,
        load_type TEXT NOT NULL CHECK(load_type IN ('external','bodyweight')),
        planned_sets INTEGER NOT NULL CHECK(planned_sets BETWEEN 1 AND 12),
        planned_reps INTEGER NOT NULL CHECK(planned_reps BETWEEN 1 AND 100),
        UNIQUE(session_id,position),UNIQUE(session_id,routine_entry_id))""",
    """CREATE TABLE session_sets (id TEXT PRIMARY KEY,
        session_entry_id TEXT NOT NULL REFERENCES session_entries(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 49),
        reps INTEGER NOT NULL CHECK(typeof(reps)='integer' AND reps BETWEEN 1 AND 1000),
        load_grams INTEGER NOT NULL CHECK(typeof(load_grams)='integer'
            AND load_grams BETWEEN 0 AND 1000000),UNIQUE(session_entry_id,position))""",
    """CREATE TRIGGER bodyweight_load_insert BEFORE INSERT ON session_sets
        WHEN NEW.load_grams<>0 AND (SELECT load_type FROM session_entries
        WHERE id=NEW.session_entry_id)='bodyweight'
        BEGIN SELECT RAISE(ABORT,'Bodyweight exercise requires zero external load');
        END""",
    """CREATE TRIGGER bodyweight_load_update BEFORE UPDATE ON session_sets
        WHEN NEW.load_grams<>0 AND (SELECT load_type FROM session_entries
        WHERE id=NEW.session_entry_id)='bodyweight'
        BEGIN SELECT RAISE(ABORT,'Bodyweight exercise requires zero external load');
        END""",
]


class DatabaseError(ValueError):
    """An unsafe path, foreign database, or unsupported schema was rejected."""


def safe_path(path: Path) -> Path:
    path = path.absolute()
    if path.suffix not in {".db", ".sqlite", ".sqlite3"}:
        raise DatabaseError("Database path must end in .db, .sqlite, or .sqlite3")
    for part in [path, *path.parents]:
        if part.is_symlink():
            raise DatabaseError("Database path cannot contain symbolic links")
    if path.exists():
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise DatabaseError("Database must be a regular file with one link")
    for ending in ["-wal", "-shm", "-journal"]:
        sidecar = path.with_name(path.name + ending)
        if sidecar.is_symlink() or (
            sidecar.exists() and (not sidecar.is_file() or sidecar.stat().st_nlink != 1)
        ):
            raise DatabaseError("Unsafe database sidecar rejected")
    return path


class Database:
    def __init__(self, path: Path):
        self.path = safe_path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            self._validate_existing()
        else:
            for ending in ["-wal", "-shm", "-journal"]:
                if self.path.with_name(self.path.name + ending).exists():
                    raise DatabaseError("Orphaned database sidecar rejected")
            fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(fd)
            with self._connection() as conn:
                conn.execute("BEGIN IMMEDIATE")
                for statement in SCHEMA:
                    conn.execute(statement)
                conn.execute(f"PRAGMA application_id={APPLICATION_ID}")
                conn.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
                conn.execute("INSERT INTO metadata VALUES (?, ?)", ("owner", OWNER))
                conn.executemany("INSERT INTO categories VALUES (?,?)", CATEGORIES)
                conn.executemany("INSERT INTO exercises VALUES (?,?,?,?)", EXERCISES)
                conn.commit()
        info = self.path.stat()
        self.identity = (info.st_dev, info.st_ino)

    def _validate_existing(self) -> None:
        try:
            with closing(
                sqlite3.connect(self.path.as_uri() + "?mode=ro&immutable=1", uri=True)
            ) as conn:
                app_id = conn.execute("PRAGMA application_id").fetchone()[0]
                version = conn.execute("PRAGMA user_version").fetchone()[0]
                if app_id != APPLICATION_ID or version != SCHEMA_VERSION:
                    raise DatabaseError("Existing database is unrelated or unsupported")
                owner = conn.execute(
                    "SELECT value FROM metadata WHERE key=?", ("owner",)
                ).fetchone()
                if owner != (OWNER,):
                    raise DatabaseError("Database ownership marker does not match")
                expected = {
                    "metadata",
                    "categories",
                    "exercises",
                    "routines",
                    "routine_entries",
                    "sessions",
                    "session_entries",
                    "session_sets",
                }
                actual = {
                    row[0]
                    for row in conn.execute(
                        "SELECT name FROM sqlite_master WHERE type='table'"
                    )
                }
                if actual != expected:
                    raise DatabaseError(
                        "Database schema does not match the application"
                    )
                required = {
                    "categories": "id,name",
                    "exercises": "id,name,category_id,load_type",
                    "routines": "id,name,description,revision,created_at,updated_at",
                    "routine_entries": (
                        "id,routine_id,position,exercise_id,planned_sets,planned_reps"
                    ),
                    "sessions": (
                        "id,routine_id,routine_name,routine_revision,"
                        "performed_on,notes,created_at"
                    ),
                    "session_entries": (
                        "id,session_id,position,routine_entry_id,exercise_id,exercise_name,"
                        "category_id,category_name,load_type,planned_sets,planned_reps"
                    ),
                    "session_sets": "id,session_entry_id,position,reps,load_grams",
                }
                for table, columns in required.items():
                    conn.execute(f"SELECT {columns} FROM {table} LIMIT 0")
        except sqlite3.DatabaseError as exc:
            raise DatabaseError("Existing file is not a valid owned database") from exc

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(
            self.path.as_uri() + "?mode=rw", uri=True, timeout=10, isolation_level=None
        )
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys=ON")
            yield conn
        finally:
            conn.close()

    @contextmanager
    def connect(self, *, write: bool = False) -> Iterator[sqlite3.Connection]:
        safe_path(self.path)
        info = self.path.stat()
        if (info.st_dev, info.st_ino) != self.identity:
            raise DatabaseError("Database file was replaced; restart after inspection")
        with self._connection() as conn:
            conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            try:
                yield conn
                conn.commit()
            except BaseException:
                conn.rollback()
                raise
