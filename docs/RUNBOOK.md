# Runbook

## Start a workspace

```sh
npm --prefix web ci
npm --prefix web run build
python run.py --port 8904 --database .runtime/reviews.sqlite
```

Use Python 3.11–3.13 and Node 24. The production frontend must be built before opening the main workspace. The API and frontend use one origin. The server binds only to loopback; stop the owned terminal process with Ctrl+C. A different database path creates a separate workspace identity and initial revision.

The original graph UI is at `/graph/`. `python run.py --legacy --port 8904` serves only the preserved standalone graph interface. Do not run both services on the same port.

## Verify

```sh
python scripts/check_sources.py
python scripts/validate.py
```

The latter runs Python tests, Node tests, syntax checks, an independent JavaScript numerical/source oracle and the TypeScript/Vite build. Logs and executed-source hashes are written under `evidence/`. Tests use temporary databases and do not modify a running review workspace.

Optional hosted-style browser checks require Chromium and Playwright 1.58.0:

```sh
python -m pip install playwright==1.58.0
python -m playwright install chromium
python scripts/browser_checks.py
```

The script owns its temporary database, loopback port and server process. It writes browser results/downloads/failure diagnostics under `.runtime/browser/`. Linux CI installs required Chromium system dependencies and uses Ubuntu 24.04. Local interactive captures use the actual CUA browser; authored CI is not presented as a completed local run.

## Review and recover

A source-integrity error means the pinned bytes differ from the manifest. Restore the matching committed files or verify an independent download into a new directory; do not edit the manifest merely to hide a mismatch.

A 409 save response means the workspace changed or another revision was accepted. Keep any useful draft export, then reload the current saved revision and reapply the intended change. On an uncertain network/server save outcome, use the unchanged retry request. Changing the document creates a new key; it does not establish whether the earlier attempt committed. Revision history and saved exports are the authoritative records.

For backup, stop the service first and copy the database together with any remaining `-wal` and `-shm` companions as one consistent set, or use SQLite's online backup mechanism. Do not copy a live main file alone. Restore to a separate path and inspect the current revision before editing. A damaged database fails closed; the app does not silently replace it with an empty one.

Draft JSON exports are importable documents. Saved report attachments additionally contain the immutable report and revision metadata; import the attachment's `document` member when creating a new draft. DTCG imports are color-only and generate a provisional pair that needs configuration.

## Recheck retained browser exports

```sh
python scripts/verify_browser_exports.py --output .runtime/browser-export-check.json
```

This verifies the committed original download bytes and their numerical contents without a local database. For the matching captured workspace, add `--database .runtime/review.sqlite` to compare all fields against SQLite opened read-only; a fresh unrelated workspace will correctly fail the identity/revision comparison. This command does not create new browser evidence. Screenshot finalization uses Pillow only to read dimensions and hash unchanged files; `python scripts/finalize_evidence.py` requires the original captures and the completed review record.
