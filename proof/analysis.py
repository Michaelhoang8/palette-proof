"""sRGB encoded-space compositing followed by WCAG relative luminance."""

from .contract import Invalid, REFERENCE, color, digest, document


def resolve(tokens):
    resolved = {}

    def visit(name, path):
        if name in path:
            raise Invalid("Alias cycle: " + " → ".join([*path, name])[:240])
        if len(path) >= 64:
            raise Invalid("Alias chain exceeds 64 tokens")
        if name not in tokens:
            raise Invalid("Missing alias target: " + name[:120])
        if name in resolved:
            if len(path) + len(resolved[name]["chain"]) > 64:
                raise Invalid("Alias chain exceeds 64 tokens")
            return resolved[name]
        value = tokens[name]["value"]
        match = REFERENCE.fullmatch(value) if isinstance(value, str) else None
        if match:
            target = visit(match[1], [*path, name])
            answer = {"rgba": target["rgba"], "chain": [name, *target["chain"]]}
        else:
            answer = {"rgba": color(value), "chain": [name]}
        resolved[name] = answer
        return answer

    for name in tokens:
        visit(name, [])
    return resolved


def over(front, back):
    # Background is already opaque. No gamma decoding before source-over.
    return [front[i] * front[3] + back[i] * (1 - front[3]) for i in range(3)] + [1.0]


def luminance(rgb):
    linear = [
        v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb[:3]
    ]
    return sum(v * weight for v, weight in zip(linear, (0.2126, 0.7152, 0.0722)))


def contrast(foreground, background, canvas):
    bg = over(background, canvas)
    fg = over(foreground, bg)
    light, dark = sorted((luminance(fg), luminance(bg)), reverse=True)
    return (light + 0.05) / (dark + 0.05), fg, bg


def threshold(pair):
    if pair["kind"] == "boundary":
        return 3.0, "1.4.11", False
    large = pair["font_size"] >= 24 or (
        pair["font_weight"] >= 700 and pair["font_size"] >= 56 / 3
    )
    return (
        (4.5 if large else 7.0) if pair["level"] == "AAA" else (3.0 if large else 4.5),
        "1.4.6" if pair["level"] == "AAA" else "1.4.3",
        large,
    )


def analyze(raw, published=None):
    doc = document(raw)
    resolved = resolve(doc["tokens"])
    results = []
    for pair in doc["pairs"]:
        fg = resolved[pair["foreground"]]
        bg = resolved[pair["background"]]
        ratio, effective_fg, effective_bg = contrast(
            fg["rgba"], bg["rgba"], color(pair["canvas"])
        )
        minimum, criterion, large = threshold(pair)
        results.append(
            {
                "id": pair["id"],
                "ratio": ratio,
                "minimum": minimum,
                "criterion": criterion,
                "large_text": large,
                "outcome": "not_applicable"
                if pair["inactive"]
                else "meets_ratio"
                if ratio >= minimum
                else "below_ratio",
                "effective_foreground": effective_fg,
                "effective_background": effective_bg,
                "foreground_chain": fg["chain"],
                "background_chain": bg["chain"],
            }
        )
    published = published or {}
    unchanged = [
        name
        for name, token in doc["tokens"].items()
        if name in published and token == published[name]
    ]
    candidates = [
        "bg.dark",
        "bg.primary",
        "bg.white",
        "text.primary",
        "text.light",
        "text.secondary",
        "link.default",
        "focus.border",
    ]
    matrix_tokens = [name for name in candidates if name in resolved]
    if len(matrix_tokens) < 2:
        matrix_tokens = sorted(resolved)[:8]
    matrix = {
        "tokens": matrix_tokens,
        "canvas": "#17191f",
        "ratios": [
            [
                contrast(resolved[fg]["rgba"], resolved[bg]["rgba"], color("#17191f"))[
                    0
                ]
                for bg in matrix_tokens
            ]
            for fg in matrix_tokens
        ],
    }
    return {
        "engine": "palette-proof-srgb-1",
        "input_sha256": digest(doc),
        "scope": "Declared uniform sRGB color contexts only. Not a WCAG conformance assessment.",
        "tokens": resolved,
        "pairs": results,
        "matrix": matrix,
        "published_tokens_unchanged": unchanged,
        "counts": {
            state: sum(p["outcome"] == state for p in results)
            for state in ("meets_ratio", "below_ratio", "not_applicable")
        },
        "manual": doc["manual"],
    }
