"""Strict, bounded routine and actual-set contracts using integer grams."""

import re
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Identifier = Annotated[str, Field(strict=True, min_length=1, max_length=64)]
Revision = Annotated[int, Field(strict=True, ge=1)]
LoadType = Literal["external", "bodyweight"]


def valid_date(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Use a calendar date in YYYY-MM-DD format")
    date.fromisoformat(value)
    return value


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Category(Contract):
    id: str
    name: str


class Exercise(Contract):
    id: str
    name: str
    category_id: str
    category_name: str
    load_type: LoadType


class PlannedEntry(Contract):
    exercise_id: Identifier
    planned_sets: Annotated[int, Field(strict=True, ge=1, le=12)]
    planned_reps: Annotated[int, Field(strict=True, ge=1, le=100)]


class RoutineInput(Contract):
    name: Annotated[str, Field(strict=True, min_length=1, max_length=120)]
    description: Annotated[str, Field(strict=True, max_length=500)] = ""
    entries: Annotated[list[PlannedEntry], Field(min_length=1, max_length=12)]

    @field_validator("name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Routine name cannot be blank")
        return value


class RoutineUpdate(RoutineInput):
    expected_revision: Revision


class RoutineEntry(PlannedEntry):
    id: str
    position: int
    exercise_name: str
    category_id: str
    category_name: str
    load_type: LoadType


class Routine(Contract):
    id: str
    name: str
    description: str
    revision: int
    created_at: str
    updated_at: str
    entries: list[RoutineEntry]


class ActualSet(Contract):
    reps: Annotated[int, Field(strict=True, ge=1, le=1000)]
    load_grams: Annotated[int, Field(strict=True, ge=0, le=1_000_000)]


class ActualEntry(Contract):
    routine_entry_id: Identifier
    sets: Annotated[list[ActualSet], Field(min_length=1, max_length=50)]


class SessionInput(Contract):
    routine_id: Identifier
    expected_routine_revision: Revision
    performed_on: str
    notes: Annotated[str, Field(strict=True, max_length=1000)] = ""
    entries: Annotated[list[ActualEntry], Field(min_length=1, max_length=12)]

    @field_validator("performed_on")
    @classmethod
    def calendar_date(cls, value: str) -> str:
        return valid_date(value)

    @model_validator(mode="after")
    def distinct_entries(self):
        if len({entry.routine_entry_id for entry in self.entries}) != len(self.entries):
            raise ValueError("Each routine entry must be logged exactly once")
        return self


class SetSnapshot(ActualSet):
    id: str
    position: int
    volume_gram_reps: int


class SessionEntry(Contract):
    id: str
    position: int
    routine_entry_id: str
    exercise_id: str
    exercise_name: str
    category_id: str
    category_name: str
    load_type: LoadType
    planned_sets: int
    planned_reps: int
    set_count: int
    total_reps: int
    volume_gram_reps: int
    sets: list[SetSnapshot]


class SessionHeader(Contract):
    id: str
    routine_id: str
    routine_name: str
    routine_revision: int
    performed_on: str
    notes: str
    created_at: str
    entry_count: int
    set_count: int
    total_reps: int
    volume_gram_reps: int


class Session(SessionHeader):
    entries: list[SessionEntry]


class Totals(Contract):
    session_count: int
    set_count: int
    total_reps: int
    volume_gram_reps: int


class ExerciseTotals(Totals):
    exercise_id: str
    exercise_name: str
    load_type: LoadType


class Summary(Totals):
    bodyweight_reps: int
    exercises: list[ExerciseTotals]


class ProgressPoint(Contract):
    session_id: str
    performed_on: str
    set_count: int
    total_reps: int
    volume_gram_reps: int
    max_load_grams: int


class Progress(Totals):
    exercise: Exercise
    points: list[ProgressPoint]


class Health(Contract):
    status: Literal["ok"]
    application: Literal["project100-workouts"]
    schema_version: Literal[1]
