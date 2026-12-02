"""HTTP routes and loopback request boundary for the workouts application."""

import json
import re
from html import escape
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import FastAPI, Query, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .db import Database
from .models import (
    Category,
    Exercise,
    Health,
    Progress,
    Routine,
    RoutineInput,
    RoutineUpdate,
    Session,
    SessionHeader,
    SessionInput,
    Summary,
)
from .service import Conflict, MissingResource, Workouts

DEFAULT_ORIGINS = ("http://127.0.0.1:8034", "http://127.0.0.1:5034")


def checked_origins(origins: tuple[str, ...]) -> tuple[str, ...]:
    for origin in origins:
        if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", origin):
            raise ValueError("Only exact http://127.0.0.1:PORT origins are supported")
        port = urlsplit(origin).port
        if port is None or not 1 <= port <= 65535:
            raise ValueError("Origin port is outside the supported range")
    if not origins:
        raise ValueError("At least one allowed origin is required")
    return origins


def create_app(
    database_path: Path,
    frontend_dir: Path | None = None,
    *,
    allowed_origins: tuple[str, ...] = DEFAULT_ORIGINS,
) -> FastAPI:
    """Create an independently configured app; import never opens a database."""
    origins = checked_origins(allowed_origins)
    hosts = {urlsplit(origin).netloc for origin in origins}
    service = Workouts(Database(database_path))
    app = FastAPI(
        title="Project 034 · Workout Programming",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
    )
    app.state.workouts = service

    @app.middleware("http")
    async def local_boundary(request: Request, call_next):
        if (
            len(request.headers.getlist("host")) != 1
            or request.headers.get("host") not in hosts
        ):
            return JSONResponse({"detail": "Untrusted request host"}, status_code=400)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            if request.headers.getlist("origin") not in [
                [origin] for origin in origins
            ] or request.headers.getlist("x-requested-with") != ["Project100"]:
                return JSONResponse(
                    {"detail": "Mutation origin or request header rejected"},
                    status_code=403,
                )
            if (
                request.method in {"POST", "PUT", "PATCH"}
                and request.headers.get("content-type", "").split(";")[0]
                != "application/json"
            ):
                return JSONResponse({"detail": "Use application/json"}, status_code=415)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; "
            "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "connect-src 'self'; frame-ancestors 'none'"
        )
        return response

    @app.exception_handler(MissingResource)
    async def missing(_request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=404)

    @app.exception_handler(ValueError)
    async def invalid_value(_request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=422)

    @app.get("/api/health", response_model=Health)
    def health():
        with service.database.connect() as conn:
            conn.execute("SELECT 1").fetchone()
        return {
            "status": "ok",
            "application": "project100-workouts",
            "schema_version": 1,
        }

    @app.exception_handler(Conflict)
    async def conflict(_request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=409)

    @app.get("/api/categories", response_model=list[Category])
    def categories():
        return service.categories()

    @app.get("/api/exercises", response_model=list[Exercise])
    def exercises(
        q: Annotated[str, Query(max_length=200)] = "",
        category_id: Annotated[str | None, Query(max_length=64)] = None,
    ):
        return service.exercises(q, category_id)

    @app.post("/api/routines", response_model=Routine, status_code=201)
    def create_routine(data: RoutineInput):
        return service.create_routine(data)

    @app.get("/api/routines", response_model=list[Routine])
    def routines():
        return service.routines()

    @app.get("/api/routines/{identifier}", response_model=Routine)
    def routine(identifier: str):
        return service.routine(identifier)

    @app.put("/api/routines/{identifier}", response_model=Routine)
    def update_routine(identifier: str, data: RoutineUpdate):
        return service.update_routine(identifier, data)

    @app.post("/api/sessions", response_model=Session, status_code=201)
    def create_session(data: SessionInput):
        return service.create_session(data)

    @app.get("/api/sessions", response_model=list[SessionHeader])
    def sessions(start: str | None = None, end: str | None = None):
        return service.sessions(start, end)

    @app.get("/api/sessions/{identifier}", response_model=Session)
    def session(identifier: str):
        return service.session(identifier)

    @app.get("/api/summary", response_model=Summary)
    def summary(start: str | None = None, end: str | None = None):
        return service.summary(start, end)

    @app.get("/api/exercises/{identifier}/progress", response_model=Progress)
    def progress(identifier: str, start: str | None = None, end: str | None = None):
        return service.progress(identifier, start, end)

    @app.get("/docs", response_class=HTMLResponse, include_in_schema=False)
    def documentation():
        schema = app.openapi()
        operations = "".join(
            "<details><summary>"
            + escape(method.upper() + " " + path)
            + "</summary><pre>"
            + escape(json.dumps(operation, indent=2))
            + "</pre></details>"
            for path, methods in schema["paths"].items()
            for method, operation in methods.items()
        )
        return (
            "<!doctype html><html lang='en'><meta charset='utf-8'>"
            "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            "<title>Workouts API reference</title><style>"
            "body{font:1rem system-ui;max-width:70rem;margin:2rem auto;padding:1rem}"
            "summary{cursor:pointer;padding:.8rem;background:#e9f1ef;margin-top:1rem}"
            "pre{white-space:pre-wrap;overflow-wrap:anywhere}"
            ":focus-visible{outline:3px solid #086b57}</style><main>"
            "<h1>Workouts API reference</h1><p>Generated from the OpenAPI contract. "
            "<a href='/openapi.json'>Download OpenAPI JSON</a>.</p>"
            "<p>Mutations require an allowed Origin and "
            "X-Requested-With: Project100 header. "
            "All training records are fictional.</p>"
            + operations
            + "<h2>Models</h2><pre>"
            + escape(json.dumps(schema.get("components", {}), indent=2))
            + "</pre></main></html>"
        )

    if frontend_dir is not None:
        directory = frontend_dir.resolve(strict=True)
        if not directory.is_dir() or not (directory / "index.html").is_file():
            raise ValueError("Frontend directory must contain a production index.html")
        app.mount("/", StaticFiles(directory=directory, html=True), name="frontend")
    return app
