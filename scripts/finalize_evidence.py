"""Bind original running-app screenshots and delivery files; requires Pillow."""

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
VIEWS = {
    "source.jpg": "Actual source/scope dialog with pinned GC data and authored-fixture distinction.",
    "specimen.jpg": "Actual saved initial text specimen and calculation controls.",
    "declared-failure.jpg": "Actual authored context below its declared ratio threshold.",
    "matrix.jpg": "Actual token ratio matrix with complete unwrapped identifiers.",
    "alias-impact.jpg": "Actual shared color.white draft override: 133 unchanged source tokens and 12 changed contexts.",
    "conflict.jpg": "Actual second-browser stale save rejection with the unaccepted draft retained.",
    "history.jpg": "Actual immutable saved revision history after the conflicting-browser workflow.",
    "manual-review.jpg": "Actual keyboard/focus observations with explicit limits; other categories remain unassessed.",
    "mobile.jpg": "Actual narrow-viewport color review; matrix scroll stays within its own region.",
    "mobile-trace.jpg": "Actual mobile dependency trace with full ratio and foreground/background alias chains.",
    "legacy.jpg": "Actual preserved graph-coloring workflow with the dark local-font presentation.",
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    entries = []
    for name, description in VIEWS.items():
        path = ROOT / "docs/screenshots" / name
        with Image.open(path) as image:
            if image.format != "JPEG":
                raise ValueError("Expected original JPEG capture")
            width, height = image.size
        entries.append(
            {
                "path": path.relative_to(ROOT).as_posix(),
                "description": description,
                "width": width,
                "height": height,
                "bytes": path.stat().st_size,
                "sha256": sha(path),
            }
        )
    report = {
        "recorded_utc": datetime.now(timezone.utc).isoformat(),
        "method": "Original parent-agent CUA JPEG captures of the running local application. No image editing or mocked screenshots.",
        "browser_review": "../../evidence/browser-review.json",
        "capture_scope": "The earlier source/specimen/failure/alias/history/conflict views precede the final nonvisual object-canvas compatibility and latest-comparison-response fences. Matrix captures include the nowrap refinement; final manual/mobile/legacy captures use the final bundle. All captures precede the later accessible-name-only explicit Select caption binding found by hosted CI. Numerical engine behavior and source tokens are unchanged.",
        "presentation_sha256_lf": {
            n: hashlib.sha256(
                (ROOT / n).read_bytes().replace(b"\r\n", b"\n")
            ).hexdigest()
            for n in [
                "web/src/main.tsx",
                "web/src/style.css",
                "web/index.html",
                "proof/server.py",
                "app.js",
                "style.css",
                "index.html",
            ]
        },
        "views": entries,
        "local_recording": False,
    }
    (ROOT / "docs/screenshots/manifest.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    inventory = []
    for path in ROOT.rglob("*"):
        relative = path.relative_to(ROOT)
        if (
            not path.is_file()
            or any(
                p
                in {
                    ".git",
                    ".runtime",
                    "node_modules",
                    "__pycache__",
                    ".ruff_cache",
                    "dist",
                }
                for p in relative.parts
            )
            or relative.as_posix() == "evidence/inventory.json"
        ):
            continue
        payload = path.read_bytes()
        policy = "exact-bytes"
        if not relative.as_posix().startswith(
            ("sources/gcds/", "web/public/fonts/")
        ) and path.suffix not in {".jpg", ".png", ".ttf", ".mp4", ".gz"}:
            try:
                payload = payload.decode("utf-8").replace("\r\n", "\n").encode("utf-8")
                policy = "utf8-lf"
            except UnicodeError:
                pass
        inventory.append(
            {
                "path": relative.as_posix(),
                "bytes": len(payload),
                "sha256": hashlib.sha256(payload).hexdigest(),
                "hash_policy": policy,
            }
        )
    (ROOT / "evidence/inventory.json").write_text(
        json.dumps(
            {
                "recorded_utc": datetime.now(timezone.utc).isoformat(),
                "files": sorted(inventory, key=lambda x: x["path"]),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(json.dumps({"screenshots": len(entries), "inventory_files": len(inventory)}))


if __name__ == "__main__":
    main()
