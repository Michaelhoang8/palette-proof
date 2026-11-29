"""Append-only local reviews with expected revision and idempotent save receipts."""

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from .analysis import analyze
from .contract import Invalid, canonical, digest
from .source import initial_document, published_tokens


class Conflict(Invalid):
    pass


class Store:
    def __init__(self, path):
        self.path = str(path)
        self.published = published_tokens()
        with self.connect() as db:
            db.executescript("""
              CREATE TABLE IF NOT EXISTS workspace(id TEXT NOT NULL);
              CREATE TABLE IF NOT EXISTS revisions(
                revision INTEGER PRIMARY KEY, created_at TEXT NOT NULL,
                note TEXT NOT NULL, document TEXT NOT NULL, input_sha256 TEXT NOT NULL,
                report TEXT NOT NULL, report_sha256 TEXT NOT NULL);
              CREATE TABLE IF NOT EXISTS receipts(key TEXT PRIMARY KEY, request_sha256 TEXT NOT NULL, revision INTEGER NOT NULL REFERENCES revisions);
              CREATE TRIGGER IF NOT EXISTS immutable_revision_update BEFORE UPDATE ON revisions BEGIN SELECT RAISE(ABORT,'Immutable revision'); END;
              CREATE TRIGGER IF NOT EXISTS immutable_revision_delete BEFORE DELETE ON revisions BEGIN SELECT RAISE(ABORT,'Immutable revision'); END;
            """)
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM workspace").fetchone():
                db.execute("INSERT INTO workspace VALUES(?)", (str(uuid.uuid4()),))
                self._insert(
                    db,
                    initial_document(),
                    "Published colors with authored usage examples; no manual checks performed.",
                )
            db.commit()

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=5, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA synchronous=FULL")
        try:
            yield db
        finally:
            db.close()

    def _insert(self, db, document, note):
        report = analyze(document, self.published)
        cursor = db.execute(
            "INSERT INTO revisions(created_at,note,document,input_sha256,report,report_sha256) VALUES(?,?,?,?,?,?)",
            (
                datetime.now(timezone.utc).isoformat(),
                note,
                canonical(document),
                digest(document),
                canonical(report),
                digest(report),
            ),
        )
        return cursor.lastrowid

    def _read(self, db, revision=None):
        row = db.execute(
            "SELECT * FROM revisions ORDER BY revision DESC LIMIT 1"
            if revision is None
            else "SELECT * FROM revisions WHERE revision=?",
            () if revision is None else (revision,),
        ).fetchone()
        if not row:
            raise Invalid("Unknown revision")
        doc, report = json.loads(row["document"]), json.loads(row["report"])
        if (
            digest(doc) != row["input_sha256"]
            or digest(report) != row["report_sha256"]
            or report["input_sha256"] != row["input_sha256"]
        ):
            raise Invalid("Stored revision integrity check failed")
        return {
            "workspace": db.execute("SELECT id FROM workspace").fetchone()[0],
            "revision": row["revision"],
            "created_at": row["created_at"],
            "note": row["note"],
            "document": doc,
            "report": report,
            "report_sha256": row["report_sha256"],
        }

    def read(self, revision=None):
        with self.connect() as db:
            return self._read(db, revision)

    def history(self):
        with self.connect() as db:
            return [
                dict(row)
                for row in db.execute(
                    "SELECT revision,created_at,note,input_sha256,report_sha256 FROM revisions ORDER BY revision DESC"
                )
            ]

    def save(self, request, checkpoint=lambda stage: None):
        # The HTTP layer validates request shape; analyze snapshots and validates
        # the document before taking the write lock, then checks the revision.
        doc = json.loads(canonical(request["document"]))
        analyze(doc, self.published)
        request_hash = digest(request)
        with self.connect() as db:
            try:
                db.execute("BEGIN IMMEDIATE")
                current = self._read(db)
                if request["workspace"] != current["workspace"]:
                    raise Conflict("Workspace changed. Reload before saving.")
                receipt = db.execute(
                    "SELECT * FROM receipts WHERE key=?", (request["key"],)
                ).fetchone()
                if receipt:
                    if receipt["request_sha256"] != request_hash:
                        raise Conflict("Save key already used for different content")
                    answer = self._read(db, receipt["revision"])
                    db.commit()
                    return {**answer, "replayed": True}
                if request["expected_revision"] != current["revision"]:
                    raise Conflict(
                        "A newer revision was saved. Reload and reapply your changes."
                    )
                revision = self._insert(db, doc, request["note"])
                db.execute(
                    "INSERT INTO receipts VALUES(?,?,?)",
                    (request["key"], request_hash, revision),
                )
                checkpoint("before_commit")
                answer = self._read(db, revision)
                db.commit()
                return {**answer, "replayed": False}
            except BaseException:
                db.rollback()
                raise
