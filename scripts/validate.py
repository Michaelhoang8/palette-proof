"""Run actual local checks and retain command logs plus exercised source hashes."""

import hashlib
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def main():
    out = ROOT / "evidence"
    out.mkdir(exist_ok=True)
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    paths = [
        p
        for folder in ["proof", "scripts", "tests", "web/src"]
        for p in (ROOT / folder).rglob("*")
        if p.is_file() and p.suffix in (".py", ".js", ".mjs", ".tsx", ".ts", ".css")
    ]
    paths += [
        ROOT / name
        for name in [
            "core.js",
            "worker.js",
            "app.js",
            "style.css",
            "index.html",
            "run.py",
            "web/package.json",
            "web/package-lock.json",
            "web/tsconfig.json",
            "web/index.html",
            ".github/workflows/test.yml",
        ]
    ]
    hashes = {p.relative_to(ROOT).as_posix(): digest(p) for p in sorted(paths)}
    commands = [
        ("sources", [sys.executable, "scripts/check_sources.py"]),
        (
            "python",
            [
                sys.executable,
                "-m",
                "unittest",
                "discover",
                "-s",
                "tests",
                "-p",
                "test_*.py",
                "-v",
            ],
        ),
        ("node", ["node", "--test"]),
        ("syntax", [npm, "run", "check"]),
        ("reference", ["node", "scripts/reference.mjs"]),
        ("build", [npm, "--prefix", "web", "run", "build"]),
    ]
    results = []
    for name, command in commands:
        run = subprocess.run(command, cwd=ROOT, capture_output=True, timeout=120)
        log = (run.stdout + run.stderr).replace(b"\r\n", b"\n")
        (out / (name + ".log")).write_bytes(log)
        results.append(
            {
                "command": command,
                "exit_code": run.returncode,
                "log": f"evidence/{name}.log",
                "log_sha256": hashlib.sha256(log).hexdigest(),
            }
        )
        print(name, run.returncode, flush=True)
        if run.returncode:
            raise RuntimeError(log.decode(errors="replace")[-4000:])
    assert hashes == {p.relative_to(ROOT).as_posix(): digest(p) for p in sorted(paths)}
    report = {
        "executed_utc": datetime.now(timezone.utc).isoformat(),
        "passed": True,
        "source_sha256": hashes,
        "source_hash_policy": "UTF-8 text normalized to LF",
        "checks": results,
        "browser_scope": "Browser CI script is authored separately. Local interactive CUA and screenshots are performed by root agent; these command checks do not claim browser coverage.",
    }
    (out / "checks.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n"
    )


if __name__ == "__main__":
    main()
