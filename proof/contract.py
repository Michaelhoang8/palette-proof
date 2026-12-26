"""Bounded JSON and document contracts; no arbitrary CSS or remote resources."""

import hashlib
import json
import math
import re

MAX_BYTES = 524288
TOKEN = re.compile(r"^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$")
REFERENCE = re.compile(r"^\{([A-Za-z0-9_.-]+)\}$")
MANUAL_IDS = ("keyboard", "focus", "names", "reflow", "color-cues")


class Invalid(ValueError):
    pass


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid("Duplicate JSON member: " + key[:80])
        result[key] = value
    return result


def decode(data):
    if len(data) > MAX_BYTES:
        raise Invalid("JSON exceeds 512 KiB")
    try:
        return json.loads(
            data.decode("utf-8"),
            object_pairs_hook=unique_object,
            parse_constant=lambda value: (_ for _ in ()).throw(
                Invalid("Non-finite JSON number")
            ),
        )
    except (UnicodeError, json.JSONDecodeError, RecursionError, ValueError) as error:
        raise Invalid("Invalid JSON: " + str(error)[:180]) from error


def canonical(value):
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False
    )


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def fields(value, allowed, required=None, label="Object"):
    if (
        type(value) is not dict
        or set(value) - set(allowed)
        or set(required or []) - set(value)
    ):
        raise Invalid(f"{label} has missing or unsupported fields")


def text(value, maximum, label, empty=False):
    if (
        not isinstance(value, str)
        or len(value) > maximum
        or (not empty and not value.strip())
    ):
        raise Invalid(f"{label} must be text of at most {maximum} characters")
    if any(
        ord(c) < 32 and c not in "\n\t" or 0xD800 <= ord(c) <= 0xDFFF for c in value
    ):
        raise Invalid(f"{label} contains unsupported characters")
    return value


def number(value, low, high, label):
    # Bound integers before conversion: huge JSON integers must not cause OverflowError.
    if (
        type(value) not in (int, float)
        or not low <= value <= high
        or not math.isfinite(value)
    ):
        raise Invalid(f"{label} must be finite and between {low} and {high}")
    return value


def color(value):
    if isinstance(value, str):
        if value == "transparent":
            return [0.0, 0.0, 0.0, 0.0]
        if not re.fullmatch(
            r"#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})", value
        ):
            raise Invalid("Use an sRGB hex color, transparent, or a whole-token alias")
        code = value[1:]
        if len(code) in (3, 4):
            code = "".join(c * 2 for c in code)
        if len(code) == 6:
            code += "ff"
        return [int(code[i : i + 2], 16) / 255 for i in (0, 2, 4, 6)]
    fields(
        value,
        ["colorSpace", "components", "alpha"],
        ["colorSpace", "components"],
        "Color",
    )
    if (
        value["colorSpace"] != "srgb"
        or type(value["components"]) is not list
        or len(value["components"]) != 3
    ):
        raise Invalid("Only three numeric sRGB components are supported")
    return [number(v, 0, 1, "sRGB component") for v in value["components"]] + [
        number(value.get("alpha", 1), 0, 1, "Alpha")
    ]


def document(raw):
    fields(
        raw,
        ["schema", "name", "tokens", "pairs", "manual"],
        ["schema", "name", "tokens", "pairs", "manual"],
        "Review document",
    )
    if type(raw["schema"]) is not int or raw["schema"] != 1:
        raise Invalid("Unsupported review schema")
    text(raw["name"], 80, "Name")
    tokens = raw["tokens"]
    if type(tokens) is not dict or not 1 <= len(tokens) <= 256:
        raise Invalid("Use 1–256 color tokens")
    for key, token in tokens.items():
        if len(key) > 120 or not TOKEN.fullmatch(key):
            raise Invalid(
                "Token paths use ASCII letters, digits, hyphens, underscores and dots"
            )
        fields(token, ["value", "description"], ["value"], "Token " + key)
        if "description" in token:
            text(token["description"], 400, "Token description", empty=True)
        if not isinstance(token["value"], str) or not REFERENCE.fullmatch(
            token["value"]
        ):
            color(token["value"])
    pairs = raw["pairs"]
    if type(pairs) is not list or not 1 <= len(pairs) <= 128:
        raise Invalid("Use 1–128 declared usage pairs")
    ids = set()
    for pair in pairs:
        fields(
            pair,
            [
                "id",
                "label",
                "foreground",
                "background",
                "canvas",
                "kind",
                "font_size",
                "font_weight",
                "level",
                "inactive",
                "sample",
            ],
            [
                "id",
                "label",
                "foreground",
                "background",
                "canvas",
                "kind",
                "font_size",
                "font_weight",
                "level",
                "inactive",
                "sample",
            ],
            "Usage pair",
        )
        if (
            not isinstance(pair["id"], str)
            or not re.fullmatch(r"[a-z][a-z0-9-]{0,47}", pair["id"])
            or pair["id"] in ids
        ):
            raise Invalid("Usage IDs must be unique lowercase identifiers")
        ids.add(pair["id"])
        text(pair["label"], 80, "Usage label")
        text(pair["sample"], 160, "Sample text")
        for key in ("foreground", "background"):
            if not isinstance(pair[key], str) or pair[key] not in tokens:
                raise Invalid("Usage references an unknown token")
        if color(pair["canvas"])[3] != 1:
            raise Invalid("The explicit canvas must be opaque")
        if (
            pair["kind"] not in ("text", "boundary")
            or pair["level"] not in ("AA", "AAA")
            or type(pair["inactive"]) is not bool
        ):
            raise Invalid("Invalid usage role, target level or inactive declaration")
        number(pair["font_size"], 1, 200, "Font size in CSS pixels")
        number(pair["font_weight"], 100, 900, "Font weight")
    manual = raw["manual"]
    if type(manual) is not dict or set(manual) != set(MANUAL_IDS):
        raise Invalid("All five manual review categories are required")
    for item in manual.values():
        fields(item, ["status", "note"], ["status", "note"], "Manual check")
        if item["status"] not in ("not_assessed", "observed_pass", "observed_issue"):
            raise Invalid("Invalid manual review status")
        text(
            item["note"],
            1200,
            "What you did and saw",
            empty=item["status"] == "not_assessed",
        )
    return raw


def import_dtcg(raw):
    """Explicit 2025.10 color-only subset; unsupported constructs fail closed."""
    tokens = {}

    def walk(node, prefix, inherited=None, depth=0):
        if depth > 12 or type(node) is not dict:
            raise Invalid("DTCG groups must be objects nested at most 12 levels")
        if "$type" in node and node["$type"] != "color":
            raise Invalid("This importer supports only the color type")
        if "$description" in node:
            text(node["$description"], 400, "DTCG description", empty=True)
        if "$value" in node:
            fields(node, ["$value", "$type", "$description"], ["$value"], "DTCG token")
            if node.get("$type", inherited) != "color" or not prefix:
                raise Invalid("This importer supports only named color tokens")
            tokens[prefix] = {"value": node["$value"]}
            if "$description" in node:
                tokens[prefix]["description"] = node["$description"]
            return
        inherited = node.get("$type", inherited)
        for key, value in node.items():
            if key in ("$type", "$description"):
                continue
            if key.startswith("$") or not re.fullmatch(r"[A-Za-z0-9_-]+", key):
                raise Invalid("Unsupported DTCG group metadata or key")
            walk(value, prefix + "." + key if prefix else key, inherited, depth + 1)
            if len(tokens) > 256:
                raise Invalid("At most 256 tokens are supported")

    walk(raw, "")
    return tokens
