# Data, standards and licences

## Published token snapshot

The source is the Canadian Digital Service's [gcds-tokens repository](https://github.com/cds-snc/gcds-tokens), commit `0449b1744d12bf83a78583da77d46441e4efbb98`, package version 1.6.0, retrieved 29 November 2026. The [official colour guidance](https://design-system.canada.ca/en/styles/colour/) provides context; the frozen JSON, rather than a live webpage, drives calculations.

The complete `tokens/base/color/tokens.json` and `tokens/global/color/tokens.json` files produce 134 color tokens. Component files and non-color tokens are outside this selection. [The source manifest](../sources/gcds/manifest.json) records exact immutable URLs, SHA-256 hashes, sizes and retrieval time. Original publisher files and licence bytes are retained unchanged; Git treats them as binary for byte preservation. Startup verifies every pinned file before extraction.

The adapter flattens dotted paths, retains descriptions and converts publisher aliases ending `.value}` to whole-token aliases. No colors are invented to inflate the source count. The two `study.*` transparency values are authored fixtures. All 18 foreground/background usage assignments, typography declarations and examples are authored inspection contexts, not official GC components or observed findings on a government page. The seeded numerical workloads and intentionally invalid test cases are also controlled fixtures.

The source is MIT licensed; see the [original licence](../sources/gcds/LICENSE). No government affiliation or endorsement is implied. `sources/study.json` is the deterministic initial review document, independently checked against the original two files.

## Reproducibility

All required source bytes are committed. `python scripts/check_sources.py` verifies local sizes and hashes without network access. The optional `--download-to DIRECTORY` retrieves the exact commit URLs into a new directory and validates all files before publishing that directory; it never replaces the accepted source files. GitHub and publisher availability are not required by CI.

## Fonts

The interface uses locally bundled Bricolage Grotesque and Geist Mono from the official Google Fonts repository. [Font provenance](../web/public/fonts/sources.json) records source paths, Git blob identifiers, exact hashes and retrieval time. Their original SIL Open Font Licences are included beside the files. No external font request is made at runtime.

## Standards and scope

The contrast formulas and declared thresholds follow [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and its [Contrast (Minimum) explanation](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Uniform alpha composition follows [Compositing and Blending Level 1](https://www.w3.org/TR/compositing-1/#simplealphacompositing). Import support is a documented subset of the [DTCG 2025.10 Format Module](https://www.designtokens.org/tr/2025.10/format/), with explicit convenience extensions. These standards are linked and paraphrased, not copied into the repository as datasets.
