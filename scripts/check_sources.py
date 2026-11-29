"""Verify frozen source/font bytes; optionally download sources into a new directory."""

import argparse
import hashlib
import json
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def verify(payload, item):
    if (
        len(payload) != item["bytes"]
        or hashlib.sha256(payload).hexdigest() != item["sha256"]
    ):
        raise ValueError("Source byte/hash mismatch: " + item["path"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download-to", type=Path)
    args = parser.parse_args()
    source = json.loads(
        (ROOT / "sources/gcds/manifest.json").read_text(encoding="utf-8")
    )
    fonts = json.loads(
        (ROOT / "web/public/fonts/sources.json").read_text(encoding="utf-8")
    )
    for item in source["files"]:
        verify((ROOT / item["path"]).read_bytes(), item)
    for item in fonts["files"]:
        verify((ROOT / "web/public/fonts" / item["path"]).read_bytes(), item)
    if args.download_to:
        target = args.download_to.resolve()
        if target.exists():
            raise ValueError("Download destination must be a new directory")
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(
            prefix="palette-source-", dir=target.parent
        ) as folder:
            stage = Path(folder) / "verified"
            stage.mkdir()
            for item in source["files"]:
                request = urllib.request.Request(
                    item["url"], headers={"User-Agent": "Palette-Proof-source-check/1"}
                )
                with urllib.request.urlopen(request, timeout=20) as response:
                    payload = response.read(2 * 1024 * 1024 + 1)
                verify(payload, item)
                (stage / Path(item["path"]).name).write_bytes(payload)
            (stage / "manifest.json").write_text(
                json.dumps(source, indent=2) + "\n", encoding="utf-8", newline="\n"
            )
            stage.rename(target)
    print(
        json.dumps(
            {
                "verified_source_files": len(source["files"]),
                "verified_font_files": len(fonts["files"]),
                "downloaded": str(args.download_to) if args.download_to else None,
            }
        )
    )


if __name__ == "__main__":
    main()
