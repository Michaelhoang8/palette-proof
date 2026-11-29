# Numerical and import contract

## Color and compositing

Input colors are `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `transparent`, or objects with `colorSpace: "srgb"`, three numeric `components` in [0, 1] and optional `alpha` in [0, 1]. Channels are encoded sRGB values. Booleans, non-finite values, out-of-range values and unsupported color spaces are rejected. Hex alpha is the exact byte divided by 255; `80` is not silently treated as one half.

The explicit canvas must be opaque. Source-over is applied first to background over canvas, then foreground over that effective background, following [Compositing and Blending Level 1](https://www.w3.org/TR/compositing-1/#simplealphacompositing). With an opaque destination, each channel is `a × source + (1 − a) × destination`. The application models uniform CSS colors in encoded sRGB. It does not model arbitrary browser rendering pipelines, wide-gamut colors, blend modes, gradients, imagery or antialiasing.

Each resulting channel `c` becomes `c / 12.92` for `c <= 0.04045`, otherwise `((c + 0.055) / 1.055)^2.4`. Relative luminance is `0.2126 R + 0.7152 G + 0.0722 B`. Contrast is `(lighter + 0.05) / (darker + 0.05)`, from [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

Decisions use the unrounded double-precision ratio. Displaying `4.50` does not turn 4.499 into a pass. Normal text requires 4.5 at AA or 7 at AAA. Large text requires 3 at AA or 4.5 at AAA: at least 24 CSS px, or at least 56/3 CSS px with declared weight at least 700. These are the 18 pt / 14 pt bold conversions used by the bounded study. The tool accepts the declared typography; it cannot establish equivalent readability of every typeface. See [Understanding Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

A boundary declaration uses 3:1 for the selected essential boundary and adjacent color under SC 1.4.11, independently of the text AA/AAA selector. The illustrative input also has an interior fill: that second adjacency is not implicitly checked. A focus-ring ratio does not establish SC 2.4.11 or 2.4.13 compliance, ring area, order, visibility or lack of occlusion. An inactive declaration produces `not_applicable`, not a pass, while retaining the measured ratio.

## Aliases and matrix

Aliases occupy the entire value, such as `{text.primary}`. Token paths are bounded ASCII dotted names. Unknown references, cycles and chains exceeding 64 nodes are rejected, including chains resolved through an already cached suffix. Reports retain each resolved chain. The matrix contains up to eight selected semantic tokens against the fixed canvas `#17191f`; its cells are ratios, not usage-specific verdicts.

The published-token count compares both value and description with the pinned source extraction. Editing a published token is permitted but it no longer counts as unchanged. This is provenance comparison, not proof of official component behavior.

## Import profile

Review documents use schema 1, with 1–256 tokens, 1–128 declared usage pairs, a name and all five manual-review categories. Required fields, unique pair IDs, explicit canvas, dimensions, enum values and bounded text are validated. HTTP JSON is at most 512 KiB; the file picker has a smaller 400 KiB bound to leave room for its JSON request envelope. Duplicate members, trailing JSON, malformed UTF-8, non-finite numbers and invalid Unicode surrogate text are rejected rather than silently normalized.

The importer supports a **color-only subset** inspired by the [DTCG 2025.10 Format Module](https://www.designtokens.org/tr/2025.10/format/): named groups nested at most 12 levels, inherited `$type: "color"`, `$value`, `$description`, whole-token aliases and numeric sRGB color objects. Hex strings and `transparent` are explicitly documented convenience extensions. DTCG is a Community Group report; this is not a complete implementation of the specification. `$extends`, `$root`, `$ref`, JSON pointers, composite types, other color spaces and unknown metadata fail closed. Original GC files use their publisher's older token shape; a separate deterministic adapter extracts those two frozen files.

A DTCG import creates one explicitly provisional usage pair. It is not evidence that the imported palette has been fully evaluated. Review documents can express additional usage pairs; the bounded UI edits the pairs already present.

## Hashes and manual evidence

Document and report hashes use this implementation's sorted-key, ASCII-escaped, compact Python JSON serialization with non-finite numbers forbidden. It is a versioned application convention, not a universal RFC 8785 canonicalization claim. Source file hashes bind exact upstream bytes.

Manual categories are keyboard operation, focus visibility/order, names/semantics, reflow/text enlargement and information beyond color. `observed_pass` or `observed_issue` requires a note; `not_assessed` remains distinct. The tool records observations without validating their truth. No aggregate WCAG pass is generated.
