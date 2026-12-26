"""Deterministic extraction from two complete, pinned official source files."""

import hashlib
import json
from pathlib import Path

from .analysis import analyze
from .contract import MANUAL_IDS, Invalid, decode

ROOT = Path(__file__).resolve().parents[1]


def published_tokens():
    manifest = json.loads(
        (ROOT / "sources/gcds/manifest.json").read_text(encoding="utf-8")
    )
    tokens = {}
    for item in manifest["files"]:
        data = (ROOT / item["path"]).read_bytes()
        if hashlib.sha256(data).hexdigest() != item["sha256"]:
            raise Invalid("Pinned source integrity failure: " + item["path"])
        if not item["path"].endswith("-color.json"):
            continue

        def walk(node, path):
            if "value" in node:
                if node.get("type") != "color" or path in tokens:
                    raise Invalid("Unexpected publisher token contract")
                value = node["value"]
                if isinstance(value, str) and value.endswith(".value}"):
                    value = value[:-7] + "}"
                tokens[path] = {"value": value}
                if "comment" in node:
                    tokens[path]["description"] = node["comment"]
                return
            for key, value in node.items():
                walk(value, path + "." + key if path else key)

        walk(decode(data), "")
    return tokens


def initial_document():
    tokens = published_tokens()
    tokens["study.overlay"] = {
        "value": "#ffffff99",
        "description": "Authored transparency fixture; not a published GC token.",
    }
    tokens["study.transparent"] = {
        "value": "transparent",
        "description": "Authored transparent surface fixture.",
    }
    specs = [
        (
            "body-dark",
            "Text on dark grey",
            "text.light",
            "bg.dark",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "body-primary",
            "Text on navy",
            "text.light",
            "bg.primary",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "large-title",
            "Big heading",
            "text.light",
            "bg.primary",
            "text",
            32,
            600,
            "AAA",
            False,
        ),
        (
            "supporting-dark",
            "Quiet text on dark grey",
            "text.secondary",
            "bg.dark",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "link-dark",
            "Link on dark grey",
            "link.default",
            "bg.dark",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "light-link",
            "Pale link on navy",
            "link.light",
            "bg.primary",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "button-focus",
            "Button you’ve tabbed to",
            "focus.text",
            "focus.background",
            "text",
            16,
            600,
            "AA",
            False,
        ),
        (
            "focus-adjacent",
            "Ring round it, on dark grey",
            "focus.border",
            "bg.dark",
            "boundary",
            16,
            400,
            "AA",
            False,
        ),
        (
            "border-dark",
            "Box outline on dark grey",
            "border.default",
            "bg.dark",
            "boundary",
            16,
            400,
            "AA",
            False,
        ),
        (
            "danger-label",
            "Delete button",
            "text.light",
            "danger.background",
            "text",
            16,
            600,
            "AA",
            False,
        ),
        (
            "danger-dark",
            "Warning text on dark grey",
            "danger.text",
            "bg.dark",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "body-white",
            "Text on white",
            "text.primary",
            "bg.white",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "secondary-white",
            "Quiet text on white",
            "text.secondary",
            "bg.white",
            "text",
            16,
            400,
            "AAA",
            False,
        ),
        (
            "link-white",
            "Link on white",
            "link.default",
            "bg.white",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "visited-white",
            "Link you’ve clicked",
            "link.visited",
            "bg.white",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "inactive-label",
            "Button that’s off",
            "disabled.text",
            "disabled.background",
            "text",
            16,
            400,
            "AA",
            True,
        ),
        (
            "overlay-dark",
            "See-through text",
            "study.overlay",
            "bg.dark",
            "text",
            16,
            400,
            "AA",
            False,
        ),
        (
            "transparent-surface",
            "See-through background",
            "text.light",
            "study.transparent",
            "text",
            16,
            400,
            "AA",
            False,
        ),
    ]
    pairs = [
        {
            "id": ident,
            "label": label,
            "foreground": fg,
            "background": bg,
            "canvas": "#17191f",
            "kind": kind,
            "font_size": size,
            "font_weight": weight,
            "level": level,
            "inactive": inactive,
            "sample": "Check your answers before you send them.",
        }
        for ident, label, fg, bg, kind, size, weight, level, inactive in specs
    ]
    doc = {
        "schema": 1,
        "name": "Government of Canada colours",
        "tokens": tokens,
        "pairs": pairs,
        "manual": {key: {"status": "not_assessed", "note": ""} for key in MANUAL_IDS},
    }
    analyze(doc, published_tokens())
    return doc
