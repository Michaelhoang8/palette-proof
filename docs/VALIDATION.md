# Validation record

The authoritative local run is [evidence/checks.json](../evidence/checks.json), with exact executed commands, log hashes and LF-normalized source hashes. It separates command-line execution from browser review and hosted automation.

| Layer | Executed local coverage |
| --- | --- |
| Python | 17 tests including source integrity, alias chains, exact thresholds, strict JSON/import, immutable revisions, concurrent saves, rollback and actual loopback HTTP |
| Node | 12 tests: original graph-coloring checks and independent contrast/source-oracle mutations |
| Reference | 134 published tokens, 18 contexts, 64 matrix cells, 2,000 seeded RGBA cases, 96 typography/role thresholds |
| Build | TypeScript type check and actual Vite production bundle |
| Peer review | Separate read-only core review and execution of all 17 Python tests; no live database mutation |

The independent scalar implementation observes a maximum ratio difference of `3.552713678800501e-15` on the frozen workload. That is numerical agreement for these cases, not a perceptual or whole-page accessibility score. See [reference.json](../evidence/reference.json) and [baseline-report.json](../evidence/baseline-report.json).

Mutation checks reject wrong ratios, states, thresholds, aliases, token provenance, matrix shape/non-finite data, fabricated manual outcomes, input hashes and effective colors. Revision tests cover one winner from concurrent expected-head saves, identical retry, changed-key payload rejection, a controlled exception before commit, immutable row triggers and stored hash corruption. There is no physical power-loss experiment.

The [hosted run 46311022210](https://github.com/Michaelhoang8/palette-proof/actions/runs/46311022210) passed actual Chromium on Ubuntu 24.04: keyboard skip-link and dialog Escape/focus return, source-token editing, conflicting browsers, an actual report download, duplicate-key rejection, manual evidence requirements, object-canvas import and narrow reflow. axe found zero violations in its selected rules on app chrome, excluding intentional contrast specimens. This is not a complete accessibility assessment. [Exact downloaded reports and source binding](../evidence/hosted-browser-provenance.json) are retained separately from local CUA screenshots.

The original graph solver remains tested, including randomized comparison with exact search. Its historical images are preserved under the original documentation and are not presented as current contrast-workspace captures.

## Actual browser evidence

The [CUA record](../evidence/browser-review.json) records alias impact, two-browser stale rejection, saved revisions, real attachment downloads, mobile layout and the preserved graph solver. The manual pass notes cover one actual keyboard activation and focus transition only; three other categories remain unassessed. Eleven original JPEGs are retained with a [hash/dimension manifest](screenshots/manifest.json). No local recording is claimed.

Both actual downloads are independently checked by `scripts/verify_browser_exports.py`: every export field matches a read-only SQLite revision, and a separate scalar implementation reconstructs token aliases, effective colors, thresholds, counts and matrix ratios. Maximum numerical difference is `1.7763568394002505e-15`. [The verification record](../evidence/browser-export-verification.json) binds exact downloaded bytes. A seventeenth Python test deliberately rehashes corrupted export contents and checks that the semantic oracle still rejects them; the earlier peer review executed the preceding 16-test suite.
