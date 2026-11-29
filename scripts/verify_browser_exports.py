"""Independently reconcile actual browser downloads, optionally against read-only SQLite."""

import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def canonical(value):
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False
    ).encode()


def sha(payload):
    return hashlib.sha256(payload).hexdigest()


def published():
    result = {}
    manifest = json.loads(
        (ROOT / "sources/gcds/manifest.json").read_text(encoding="utf-8")
    )
    for entry in manifest["files"]:
        payload = (ROOT / entry["path"]).read_bytes()
        assert sha(payload) == entry["sha256"]
        if not entry["path"].endswith("-color.json"):
            continue

        def descend(node, parts):
            if "value" in node:
                value = node["value"]
                if value.endswith(".value}"):
                    value = value[:-7] + "}"
                token = {"value": value}
                if "comment" in node:
                    token["description"] = node["comment"]
                result[".".join(parts)] = token
            else:
                for key, value in node.items():
                    descend(value, [*parts, key])

        descend(json.loads(payload), [])
    assert len(result) == 134
    return result


def components(value):
    if isinstance(value, dict):
        return [*value["components"], value.get("alpha", 1)]
    if value == "transparent":
        return [0.0, 0.0, 0.0, 0.0]
    digits = value[1:]
    if len(digits) in (3, 4):
        digits = "".join(c * 2 for c in digits)
    if len(digits) == 6:
        digits += "ff"
    return [int(digits[i : i + 2], 16) / 255 for i in range(0, 8, 2)]


def effective(foreground, background, canvas):
    bg = [c + background[3] * (b - c) for b, c in zip(background[:3], canvas[:3])]
    fg = [b + foreground[3] * (f - b) for f, b in zip(foreground[:3], bg)]

    def light(channels):
        return (
            sum(
                w * (c / 12.92 if c <= 0.04045 else math.pow((c + 0.055) / 1.055, 2.4))
                for w, c in zip([0.2126, 0.7152, 0.0722], channels)
            )
            + 0.05
        )

    a, b = light(fg), light(bg)
    return max(a / b, b / a), [*fg, 1], [*bg, 1]


def verify_export(value, source):
    doc, report = value["document"], value["report"]
    assert report["input_sha256"] == sha(canonical(doc))
    assert value["report_sha256"] == sha(canonical(report))
    assert report["engine"] == "palette-proof-srgb-1"
    assert report["manual"] == doc["manual"]
    assert set(report["tokens"]) == set(doc["tokens"])
    resolved = {}

    def resolve(name, path=()):
        assert name not in path and len(path) < 64
        raw = doc["tokens"][name]["value"]
        chain = [*path, name]
        if isinstance(raw, str) and raw.startswith("{"):
            return resolve(raw[1:-1], tuple(chain))
        return components(raw), chain

    maximum = 0.0

    def close(a, b):
        nonlocal maximum
        assert math.isfinite(a) and math.isfinite(b)
        maximum = max(maximum, abs(a - b))
        assert abs(a - b) <= 2e-13

    for name in doc["tokens"]:
        rgba, chain = resolve(name)
        resolved[name] = rgba
        assert report["tokens"][name]["chain"] == chain
        assert len(report["tokens"][name]["rgba"]) == 4
        for a, b in zip(report["tokens"][name]["rgba"], rgba):
            close(a, b)
    assert len(report["pairs"]) == len(doc["pairs"])
    counts = Counter()
    for pair, row in zip(doc["pairs"], report["pairs"], strict=True):
        assert row["id"] == pair["id"]
        ratio, fg, bg = effective(
            resolved[pair["foreground"]],
            resolved[pair["background"]],
            components(pair["canvas"]),
        )
        close(row["ratio"], ratio)
        for name, values in [
            ("effective_foreground", fg),
            ("effective_background", bg),
        ]:
            assert len(row[name]) == 4
            for a, b in zip(row[name], values):
                close(a, b)
        large = pair["kind"] == "text" and (
            pair["font_size"] >= 24
            or pair["font_size"] >= 14 * 96 / 72
            and pair["font_weight"] >= 700
        )
        minimum = (
            3
            if pair["kind"] == "boundary"
            else (4.5 if large else 7)
            if pair["level"] == "AAA"
            else (3 if large else 4.5)
        )
        criterion = (
            "1.4.11"
            if pair["kind"] == "boundary"
            else "1.4.6"
            if pair["level"] == "AAA"
            else "1.4.3"
        )
        outcome = (
            "not_applicable"
            if pair["inactive"]
            else "meets_ratio"
            if ratio >= minimum
            else "below_ratio"
        )
        assert (
            row["minimum"],
            row["large_text"],
            row["criterion"],
            row["outcome"],
        ) == (minimum, large, criterion, outcome)
        for role in ["foreground", "background"]:
            assert row[role + "_chain"] == resolve(pair[role])[1]
        counts[outcome] += 1
    assert report["counts"] == {
        k: counts[k] for k in ["meets_ratio", "below_ratio", "not_applicable"]
    }
    assert sorted(report["published_tokens_unchanged"]) == sorted(
        name for name, token in doc["tokens"].items() if source.get(name) == token
    )
    matrix = report["matrix"]
    assert matrix["canvas"] == "#17191f"
    assert len(matrix["ratios"]) == len(matrix["tokens"])
    for i, name in enumerate(matrix["tokens"]):
        assert len(matrix["ratios"][i]) == len(matrix["tokens"])
        for j, other in enumerate(matrix["tokens"]):
            close(
                matrix["ratios"][i][j],
                effective(
                    resolved[name], resolved[other], components(matrix["canvas"])
                )[0],
            )
    return maximum


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path)
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "evidence/browser-export-verification.json",
    )
    args = parser.parse_args()
    source = published()
    connection = (
        sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
        if args.database
        else None
    )
    checked = []
    try:
        for revision in [3, 4]:
            path = ROOT / f"evidence/browser-revision-{revision}.json"
            payload = path.read_bytes()
            value = json.loads(payload)
            assert value["revision"] == revision
            error = verify_export(value, source)
            if connection:
                row = connection.execute(
                    "SELECT created_at,note,document,report,report_sha256 FROM revisions WHERE revision=?",
                    [revision],
                ).fetchone()
                assert row and (
                    value["created_at"],
                    value["note"],
                    value["document"],
                    value["report"],
                    value["report_sha256"],
                ) == (row[0], row[1], json.loads(row[2]), json.loads(row[3]), row[4])
                assert (
                    value["workspace"]
                    == connection.execute("SELECT id FROM workspace").fetchone()[0]
                )
            statuses = {k: v["status"] for k, v in value["document"]["manual"].items()}
            assert statuses == {
                k: "observed_pass"
                if revision == 4 and k in ["focus", "keyboard"]
                else "not_assessed"
                for k in ["focus", "keyboard", "names", "reflow", "color-cues"]
            }
            checked.append(
                {
                    "revision": revision,
                    "file": path.relative_to(ROOT).as_posix(),
                    "bytes": len(payload),
                    "sha256": sha(payload),
                    "maximum_numerical_error": error,
                    "manual_statuses": statuses,
                    "exact_database_match": connection is not None,
                }
            )
    finally:
        if connection:
            connection.close()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    result = {
        "executed_utc": datetime.now(timezone.utc).isoformat(),
        "passed": True,
        "method": "Independent stdlib source extraction, alias/compositing/threshold checks; optional read-only direct SQLite comparison. No proof modules imported.",
        "scope": "Verifies retained browser-download contents and preservation of the exact scoped manual notes, not the truth of a complete accessibility assessment.",
        "exports": checked,
        "verifier_sha256_lf": sha(Path(__file__).read_bytes().replace(b"\r\n", b"\n")),
    }
    args.output.write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
