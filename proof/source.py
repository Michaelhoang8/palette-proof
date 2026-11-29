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
            "Body on dark",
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
            "Body on primary",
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
            "Large heading",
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
            "Secondary on dark · trial",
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
            "Default link on dark · trial",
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
            "Light link on primary",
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
            "Focused button label",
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
            "Focus ring against dark · trial",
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
            "Control boundary against dark",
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
            "Danger button label",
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
            "Danger text on dark · trial",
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
            "Body on white",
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
            "Secondary on white",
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
            "Visited link on white",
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
            "Declared inactive control",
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
            "Translucent text · fixture",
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
            "Explicit canvas · fixture",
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
            "sample": "Review the details before continuing.",
        }
        for ident, label, fg, bg, kind, size, weight, level, inactive in specs
    ]
    doc = {
        "schema": 1,
        "name": "GC tokens · authored usage study",
        "tokens": tokens,
        "pairs": pairs,
        "manual": {key: {"status": "not_assessed", "note": ""} for key in MANUAL_IDS},
    }
    analyze(doc, published_tokens())
    return doc
