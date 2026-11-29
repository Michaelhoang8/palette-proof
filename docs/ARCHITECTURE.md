# Architecture

The React/TypeScript workspace sends complete bounded documents to a loopback Python service. Numerical analysis is pure with respect to the document and pinned published-token map. SQLite stores accepted immutable revisions; it is not used as a cache for partially analyzed drafts.

```text
Pinned publisher files → verified extraction → initial review document
                                             ↓
React draft → strict contract → alias/compositing analysis → numerical report
                         ↓ expected revision + workspace + retry key
                  SQLite transaction → immutable revision + save receipt
                                             ↓
                              saved JSON attachment / history
```

## Draft ownership

Edits clone the current draft and invalidate the displayed report. Analysis is debounced 180 ms, uses an AbortController and an increasing request epoch, and has a 10-second client deadline. A late response cannot replace a newer draft's report. Imports pass raw UTF-8 text to the server so duplicate JSON keys remain detectable. Loading, saving and importing disable mutating controls. A historical comparison is separate from the current saved head and draft. Comparison requests also use a latest-request fence; an older response cannot replace a newer selection.

Drafts live only in browser memory. Reloading the saved revision deliberately discards unsaved edits. This is not a collaborative editor or offline-sync application.

## Accepted revisions

The database has a generated workspace identity. A save carries that identity, the expected current revision, a caller-generated retry key, note and complete document. Analysis and request validation happen before `BEGIN IMMEDIATE`. Within the transaction, an existing retry receipt is compared against the exact request hash. An identical retry returns its original accepted revision; the same key with a changed payload is rejected. Otherwise the current revision must match the expected revision, and revision plus receipt are committed together.

A retried older receipt may return its original revision even if another save has advanced the head. A subsequent edit from that stale revision is rejected; reload to reconcile. This ordering makes uncertain saves idempotent without pretending their receipt is always the newest head.

Revision rows reject updates and deletes through SQLite triggers. Reads verify serialized document/report hashes. WAL and synchronous FULL are enabled. Controlled pre-commit failure tests demonstrate transaction rollback and concurrency tests demonstrate one accepted winner. These tests do not demonstrate arbitrary hardware power-loss durability or defend against a trusted local user replacing the database and hashes together.

## HTTP boundary

The service binds to 127.0.0.1. Requests require a matching loopback Host, and an Origin header, when present, must match that Host. POST accepts one bounded Content-Length, no transfer encoding, application/json and a five-second body deadline. Static paths are explicitly enumerated; project source, database and node_modules are not exposed. The CSP allows self-hosted scripts/fonts/connections and inline styles needed for validated color specimens.

This is a single-user local review tool. There is no authentication, TLS termination, distributed locking, rate limiter or public-hosting claim. The threaded standard-library server is not intended for hostile internet deployment.

## Preserved original

The original graph-coloring engine and worker remain unchanged. The old UI is available under `/graph/` and receives the dark local-font styling. Its randomized exact-search tests remain part of the Node suite. Graph coloring and color contrast are separate algorithms; the documentation does not conflate them.
