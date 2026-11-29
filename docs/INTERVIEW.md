# Interview guide

## Conversational overview

“I built a local design-token review tool around real Canadian Digital Service color tokens. The main challenge was making a color result explainable: which aliases produced it, which background and canvas were assumed, and whether the unrounded ratio meets the declared text or boundary threshold. I added editable specimens, shared-token impact, strict imports and immutable review revisions. Accessibility is broader than contrast, so keyboard, focus, semantics and reflow observations are recorded separately with notes instead of being automatically marked passed. I also preserved the original graph-coloring project. The rebuilt tool uses React and TypeScript with a small Python and SQLite service, and I checked its numerical output against an independently written JavaScript implementation.”

## Concrete technical discussion

**Where did the data come from?** Two complete color-token JSON files from the official `cds-snc/gcds-tokens` repository at a fixed commit. There are 134 publisher tokens, two clearly labeled transparency fixtures and 18 authored usage contexts. The usage results are not findings against a government site.

**Why is alpha compositing before luminance important?** A translucent foreground is not the same visible color on every background. The tool resolves the declared canvas and background first, composites encoded sRGB colors, then linearizes the effective colors for relative luminance.

**What was a useful boundary test?** Ratios 4.499 and 4.501 can both display as 4.50, but must produce different normal-text AA decisions. Another test checks exact 14 pt bold conversion instead of rounding it down to 18.5 CSS pixels. Alias chains must remain bounded even when their suffix has already been cached.

**How do concurrent edits work?** Every save states its expected revision and workspace identity. A SQLite immediate transaction accepts only the current head, while an idempotency receipt lets an identical uncertain request return its original result. A stale browser gets a visible conflict. It is a single-user local tool with conflict protection, not a distributed collaborative editor.

**What is independent verification here?** A second implementation reads the original publisher files, resolves aliases and recomputes compositing and thresholds in JavaScript. It compares all source tokens, authored contexts, matrix cells and seeded cases, and its tests deliberately corrupt reports to ensure it rejects mismatches. Separate Python tests exercise persistence and HTTP contracts.

**What are the limits?** No complete WCAG certification, real-page DOM scan, assistive-technology audit, gradient/image analysis or production rollout is claimed. The font rendering is a visual specimen; numerical decisions use declared colors and typography. Manual notes are user observations, not verified facts.

## Role alignment

The reference opening is Ping Identity's Staff UX Engineer in Vancouver. Shared components, React/TypeScript, token architecture, accessibility and design-system testing align with the project. Staff scope and cross-team production experience are not implied by this portfolio artifact. Explain the work you understand and can demonstrate; do not present generated code or test evidence as employment experience.
