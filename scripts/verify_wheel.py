"""Verify the installed wheel over real HTTP, including a persisted restart."""

import json
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import venv
from pathlib import Path


def main():
    root = Path(__file__).resolve().parents[1]
    qa = root / ".qa"
    qa.mkdir(exist_ok=True)
    wheels = list((root / "backend" / "dist").glob("*.whl"))
    assert len(wheels) == 1, "Expected one wheel"
    with tempfile.TemporaryDirectory(prefix="wheel-", dir=qa) as folder:
        temporary = Path(folder)
        environment = temporary / "environment"
        venv.EnvBuilder(with_pip=True).create(environment)
        python = environment / "bin" / "python"
        subprocess.run(
            [
                str(python),
                "-m",
                "pip",
                "--disable-pip-version-check",
                "install",
                "--constraint",
                str(root / "backend/requirements-dev.txt"),
                str(wheels[0]),
            ],
            check=True,
            cwd=temporary,
        )
        subprocess.run(
            [
                str(python),
                "-I",
                "-c",
                "import workouts,pathlib,sys; "
                "p=pathlib.Path(workouts.__file__).resolve(); "
                "assert 'site-packages' in p.parts; "
                "assert p.is_relative_to(pathlib.Path(sys.prefix)); "
                "print('PASS: installed import outside source tree')",
            ],
            check=True,
            cwd=temporary,
        )
        subprocess.run([str(python), "-m", "pip", "check"], check=True, cwd=temporary)
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        base = f"http://127.0.0.1:{port}"

        def request(path, payload=None, method=None):
            headers = {"Origin": base, "X-Requested-With": "Project100"}
            if payload is not None:
                headers["Content-Type"] = "application/json"
            req = urllib.request.Request(
                base + path,
                data=json.dumps(payload).encode() if payload else None,
                headers=headers,
                method=method,
            )
            with urllib.request.urlopen(req, timeout=5) as response:
                return None if response.status == 204 else json.load(response)

        def start():
            process = subprocess.Popen(
                [
                    str(python),
                    "-I",
                    "-m",
                    "workouts",
                    "--db",
                    str(temporary / "probe.sqlite"),
                    "--port",
                    str(port),
                ],
                cwd=temporary,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            for _ in range(100):
                if process.poll() is not None:
                    raise RuntimeError("Installed server failed to start")
                try:
                    request("/api/health")
                    return process
                except (urllib.error.URLError, TimeoutError):
                    time.sleep(0.05)
            process.terminate()
            process.wait(timeout=10)
            raise RuntimeError("Installed server not ready")

        process = start()
        try:
            template = request(
                "/api/routines",
                {
                    "name": "Installed Routine",
                    "description": "Fictional package verification",
                    "entries": [
                        {"exercise_id": "squat", "planned_sets": 2, "planned_reps": 5},
                        {"exercise_id": "pushup", "planned_sets": 1, "planned_reps": 8},
                    ],
                },
            )
            payload = {
                "routine_id": template["id"],
                "expected_routine_revision": 1,
                "performed_on": "2026-11-20",
                "notes": "Synthetic installed session",
                "entries": [
                    {
                        "routine_entry_id": entry["id"],
                        "sets": [
                            {
                                "reps": entry["planned_reps"],
                                "load_grams": 0
                                if entry["load_type"] == "bodyweight"
                                else 60000,
                            }
                            for _ in range(entry["planned_sets"])
                        ],
                    }
                    for entry in template["entries"]
                ],
            }
            session = request("/api/sessions", payload)
            path = "/api/sessions/" + session["id"]
            assert session["volume_gram_reps"] == 600000
            revised = request(
                "/api/routines/" + template["id"],
                {
                    "name": "Changed Installed Template",
                    "description": "Updated fixture",
                    "entries": [
                        {"exercise_id": "press", "planned_sets": 1, "planned_reps": 3}
                    ],
                    "expected_revision": 1,
                },
                method="PUT",
            )
            assert revised["revision"] == 2
            assert request(path) == session
            try:
                request("/api/sessions", payload)
            except urllib.error.HTTPError as error:
                assert error.code == 409
            else:
                raise AssertionError("Stale routine revision was accepted")
        finally:
            process.terminate()
            process.wait(timeout=10)
        process = start()
        try:
            assert request(path) == session
            summary = request("/api/summary")
            assert (
                summary["session_count"],
                summary["set_count"],
                summary["total_reps"],
                summary["bodyweight_reps"],
                summary["volume_gram_reps"],
            ) == (1, 3, 18, 8, 600000)
            progress = request("/api/exercises/squat/progress")
            assert (
                progress["session_count"] == 1
                and progress["volume_gram_reps"] == 600000
            )
            assert request("/api/summary?end=2026-11-20")["session_count"] == 0
            assert request("/api/routines/" + template["id"])["revision"] == 2
            assert request(path)["routine_name"] == "Installed Routine"
        finally:
            process.terminate()
            process.wait(timeout=10)
    print(
        "PASS: installed wheel, real routine/session HTTP workflow, exact volume, "
        "immutable snapshots, revision conflicts and restart persistence"
    )


if __name__ == "__main__":
    main()
