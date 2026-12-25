# Palette Proof

Two tools that catch design mistakes most people never see. One finds what breaks when an app is translated. The other checks whether colours have enough contrast to read.

## Lost in the post: what breaks in translation

<p align="center"><img src="docs/screenshots/letters.webp" alt="Fifty-six postage stamps, one for each language, some with a red postmark counting mistakes. Opening one shows the broken phrases" width="100%"></p>

An app gets translated by people working from a spreadsheet. They can't see the screen, and the person who approves it usually can't read it. So a blank gets renamed or a button loses its tag, and nobody notices.

This checker finds those mistakes without knowing the language. I ran it on the **27,268 translated phrases, in 56 languages**, of Excalidraw, a popular open-source drawing app.

**Download the repo and open [`letters/index.html`](letters/index.html) in a browser.** Nothing to install. You can check your own JSON or gettext files there too, and they never leave your computer.

| What it found | |
|---|---|
| **24** break the screen | In Spanish, a limit reads "máximo {{mix}} caracteres" instead of showing the number. In Arabic and Hebrew, the crash page tells people to press a button that isn't there. |
| **7** mislead | In Thai, "Bar chart" and "Radar chart" have the same name in one menu. |
| **25** are slips | In Russian, the word for "arrow" starts with a Latin C, so searching for it fails. |

<details>
<summary>How it works, and its limits</summary>

- Each translation is compared with the original for its shape: blanks to fill in, links and buttons, numbers in any script, mixed alphabets, stray spaces, and menus where two choices read the same.
- To test it, the test suite damages hundreds of correct phrases in seven languages. Every planted mistake has to be found.
- It can't judge whether a translation is good, natural or polite. Only a speaker can.
- The app only offers languages that are at least 85% translated. Eight of the 24 broken phrases are in languages people can pick today: Arabic, Hebrew, Persian, Spanish and Hindi. The other 16 are in Sinhala, which isn't offered yet.
- `node letters/build.mjs` runs it all again in a second.
- Phrases are from [Excalidraw](https://github.com/excalidraw/excalidraw) as of 22 December 2026, under its [MIT licence](letters/phrases/LICENSE). This project isn't connected to it.
</details>

## Colour contrast review

Inspect color-token usage, trace aliases, record manual accessibility observations, and save review revisions. The main workspace combines a large live specimen with an editable usage contract, a ratio matrix and an append-only review history. It runs locally with React, TypeScript, Python and SQLite.

The source is **134 published GC Design System color tokens**, pinned to version 1.6.0. Two transparency tokens and 18 usage contexts are clearly identified as authored study fixtures. The initial study has 13 contexts meeting their declared ratio, four below it and one declared inactive. These results describe the study, not the accessibility of the GC Design System or a government website.

### Run

Requires Python 3.11–3.13 and Node 24 with npm. No account, API key or external service is required at runtime.

```sh
npm --prefix web ci
npm --prefix web run build
python run.py --port 8904
```

Open **http://127.0.0.1:8904/**. The default database is `.runtime/reviews.sqlite`. Use `--database PATH` for a separate review workspace. Source and font files are bundled; npm is needed only to install build dependencies.

### Review a change

1. Select a context, inspect its specimen and expand the calculation details. The foreground/background token chains and effective composited colors are retained in the report.
2. Edit the declared role, text size, weight, target, canvas or selected token. A shared primitive can change several contexts through aliases; the changed-context count compares against the selected saved revision.
3. Use **Token matrix** for exploratory ratios. Its fixed canvas and lack of usage-specific thresholds are explicit.
4. Record keyboard, focus, accessible-name, reflow and non-color-cue observations in **Manual review**. A recorded pass or issue requires a note; unassessed checks never become automatic passes.
5. Add a revision note and save. A stale browser cannot overwrite a newer revision. An identical uncertain save can be retried with the same key; a changed payload cannot reuse that key.
6. Compare a historical revision and download its complete document, numerical report and hashes. Imports accept the review document or a documented, bounded DTCG color subset.

Unsaved changes are held in the browser only. **Reload saved** deliberately discards them. A saved report is an immutable snapshot; it is distinct from an unsaved draft export.

### What the calculations mean

The engine resolves whole-token aliases, composites encoded sRGB foreground over background over an explicit opaque canvas, then computes WCAG relative luminance and contrast. It uses the unrounded ratio for AA/AAA decisions and the declared CSS text size/weight for large-text thresholds. Boundary checks cover one declared essential boundary against one adjacent color.

Contrast is one part of accessibility. This tool does not inspect a page DOM, establish focus area or occlusion, validate screen-reader behavior, inspect gradients/images, or certify WCAG conformance. Font rasterization and visual perception are outside the scalar color calculation. See the [numerical and import contract](docs/CONTRAST_CONTRACT.md).

### Evidence

`python scripts/validate.py` executes the retained checks and rewrites their command logs and source hashes. Current local evidence covers:

- 17 Python tests: strict import, thresholds, alias ownership, transactional revisions, concurrent stale saves, integrity failures and actual HTTP boundaries.
- 12 Node tests: the preserved graph solver tests plus mutations against an independently implemented JavaScript contrast/source oracle.
- All 134 published tokens, 18 usage contexts, 64 matrix cells, 2,000 seeded compositing cases and 96 threshold combinations; maximum observed ratio difference `3.552713678800501e-15`.
- TypeScript compilation and the actual Vite production build.

[Executed checks](evidence/checks.json), [independent reference](evidence/reference.json), [baseline report](evidence/baseline-report.json) and [peer review](evidence/independent-review.json) retain their exact execution scope. The [successful hosted run](https://github.com/Michaelhoang8/palette-proof/actions/runs/46311022210) passed Linux/Windows checks and actual Chromium workflows: downloads, conflicting saves, keyboard focus, narrow reflow and an axe scan of app chrome. That scan found zero violations in its selected rules; intentionally varied contrast specimens were excluded. This does not establish complete accessibility conformance. [Retained hosted evidence](evidence/hosted-browser-provenance.json).

The browser review exercised alias edits, two-browser conflicts, revision downloads, one keyboard/focus transition, mobile reflow and the preserved graph solver. [Browser observations](evidence/browser-review.json) and [independent download reconciliation](evidence/browser-export-verification.json) retain the exact scope. The latter matches both downloads to read-only SQLite and independently recomputes their numerical results (maximum difference `1.7763568394002505e-15`).

### Running-workflow screenshots

These are original captures of the running app. [The capture manifest](docs/screenshots/manifest.json) records exact JPEG hashes, dimensions and the small changes made during review.

![Color usage specimen](docs/screenshots/specimen.jpg)

![Shared-token alias impact](docs/screenshots/alias-impact.jpg)

![Immutable review history](docs/screenshots/history.jpg)

[Source and scope](docs/screenshots/source.jpg) · [Below-ratio context](docs/screenshots/declared-failure.jpg) · [Ratio matrix](docs/screenshots/matrix.jpg) · [Stale-save conflict](docs/screenshots/conflict.jpg) · [Scoped manual observations](docs/screenshots/manual-review.jpg) · [Mobile workspace](docs/screenshots/mobile.jpg) · [Mobile dependency trace](docs/screenshots/mobile-trace.jpg) · [Preserved graph solver](docs/screenshots/legacy.jpg)

### Project context

The original graph-coloring project remains available at **/graph/** with its solver and tests preserved. Its [original documentation](docs/legacy/README.md) and historical images remain available; those images predate the rebuilt dark theme.

[Architecture](docs/ARCHITECTURE.md) · [Data and licences](docs/DATA.md) · [Runbook](docs/RUNBOOK.md) · [Validation scope](docs/VALIDATION.md)

Original project code is MIT licensed. GC token files retain their upstream MIT licence; Bricolage Grotesque and Geist Mono retain their SIL Open Font Licences.
