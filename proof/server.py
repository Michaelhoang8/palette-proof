"""Loopback-only review service; bounded requests and an explicit static allowlist."""

import json
import re
import socket
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from .analysis import analyze
from .contract import (
    MAX_BYTES,
    MANUAL_IDS,
    Invalid,
    decode,
    fields,
    import_dtcg,
    number,
    text,
)
from .source import ROOT, initial_document
from .store import Conflict, Store


def handler_for(store, web_root=None):
    web = Path(web_root or ROOT / "web/dist")
    assets = {
        "/": (web / "index.html", "text/html"),
        "/fonts/display.ttf": (ROOT / "web/public/fonts/display.ttf", "font/ttf"),
        "/fonts/mono.ttf": (ROOT / "web/public/fonts/mono.ttf", "font/ttf"),
    }
    for p in (web / "assets").glob("*"):
        if p.is_file() and p.suffix in (".js", ".css", ".ttf", ".woff2"):
            assets["/assets/" + p.name] = (
                p,
                {
                    ".js": "text/javascript",
                    ".css": "text/css",
                    ".ttf": "font/ttf",
                    ".woff2": "font/woff2",
                }[p.suffix],
            )
    for name in ("index.html", "style.css", "app.js", "core.js", "worker.js"):
        assets["/graph/" + ("" if name == "index.html" else name)] = (
            ROOT / name,
            {".html": "text/html", ".css": "text/css", ".js": "text/javascript"}[
                Path(name).suffix
            ],
        )

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *_):
            pass

        def boundary(self):
            hosts = self.headers.get_all("Host", [])
            if len(hosts) != 1 or hosts[0] not in (
                f"127.0.0.1:{self.server.server_port}",
                f"localhost:{self.server.server_port}",
            ):
                self.reply(400, {"error": "Use this service's loopback Host header"})
                return False
            origins = self.headers.get_all("Origin", [])
            if origins and (len(origins) != 1 or origins[0] != "http://" + hosts[0]):
                self.reply(403, {"error": "Cross-origin requests are not accepted"})
                return False
            return True

        def reply(self, status, value, media="application/json", attachment=False):
            body = (
                value
                if isinstance(value, bytes)
                else json.dumps(value, ensure_ascii=True, allow_nan=False).encode()
            )
            self.send_response(status)
            self.send_header(
                "Content-Type",
                media
                + (
                    "; charset=utf-8"
                    if media.startswith("text/") or media == "application/json"
                    else ""
                ),
            )
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; connect-src 'self'; worker-src 'self'",
            )
            if attachment:
                self.send_header(
                    "Content-Disposition",
                    'attachment; filename="palette-proof-review.json"',
                )
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def body(self):
            if (
                self.headers.get_content_type() != "application/json"
                or self.headers.get_all("Transfer-Encoding")
            ):
                raise Invalid("Use a Content-Length JSON request")
            lengths = self.headers.get_all("Content-Length", [])
            if len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,7}", lengths[0]):
                raise Invalid("A single bounded Content-Length is required")
            length = int(lengths[0])
            if length < 2 or length > MAX_BYTES:
                raise Invalid("Request must be 2 bytes through 512 KiB")
            deadline = time.monotonic() + 5
            chunks, remaining = [], length
            while remaining:
                timeout = deadline - time.monotonic()
                if timeout <= 0:
                    raise Invalid("Request body deadline exceeded")
                self.connection.settimeout(timeout)
                try:
                    chunk = self.rfile.read1(min(65536, remaining))
                except (socket.timeout, OSError) as error:
                    raise Invalid("Request body deadline exceeded") from error
                if not chunk:
                    raise Invalid("Incomplete request body")
                chunks.append(chunk)
                remaining -= len(chunk)
            return decode(b"".join(chunks))

        def do_GET(self):
            if not self.boundary():
                return
            path = urlsplit(self.path).path
            try:
                if path == "/api/current":
                    self.reply(200, store.read())
                elif path == "/api/history":
                    self.reply(200, store.history())
                elif path == "/api/baseline":
                    self.reply(200, initial_document())
                elif match := re.fullmatch(
                    r"/api/revisions/([1-9][0-9]{0,8})(/export)?", path
                ):
                    self.reply(
                        200, store.read(int(match[1])), attachment=bool(match[2])
                    )
                elif path in assets:
                    file, media = assets[path]
                    self.reply(200, file.read_bytes(), media)
                else:
                    self.reply(404, {"error": "Not found"})
            except Invalid as error:
                self.reply(400, {"error": str(error)})
            except Exception:
                self.reply(
                    500,
                    {
                        "error": "Local read failed. Check the source/build/database integrity."
                    },
                )

        do_HEAD = do_GET

        def do_POST(self):
            if not self.boundary():
                return
            try:
                path = urlsplit(self.path).path
                if path not in ("/api/analyze", "/api/save", "/api/import"):
                    self.reply(404, {"error": "Not found"})
                    return
                value = self.body()
                if path == "/api/analyze":
                    self.reply(200, analyze(value, store.published))
                elif path == "/api/import":
                    fields(
                        value,
                        ["format", "source_text"],
                        ["format", "source_text"],
                        "Import",
                    )
                    text(value["source_text"], MAX_BYTES, "Imported JSON")
                    imported = decode(value["source_text"].encode("utf-8"))
                    mode = value["format"]
                    if mode == "auto":
                        mode = (
                            "review"
                            if type(imported) is dict and "schema" in imported
                            else "dtcg"
                        )
                    if mode == "review":
                        doc = imported
                    elif mode == "dtcg":
                        tokens = import_dtcg(imported)
                        if not tokens:
                            raise Invalid("No color tokens in this import")
                        names = list(tokens)
                        doc = {
                            "schema": 1,
                            "name": "Imported color study",
                            "tokens": tokens,
                            "pairs": [
                                {
                                    "id": "imported-pair",
                                    "label": "Imported context · configure usage",
                                    "foreground": names[0],
                                    "background": names[min(1, len(names) - 1)],
                                    "canvas": "#17191f",
                                    "kind": "text",
                                    "font_size": 16,
                                    "font_weight": 400,
                                    "level": "AA",
                                    "inactive": False,
                                    "sample": "Inspect this declared color context.",
                                }
                            ],
                            "manual": {
                                key: {"status": "not_assessed", "note": ""}
                                for key in MANUAL_IDS
                            },
                        }
                    else:
                        raise Invalid("Import format must be review or dtcg")
                    self.reply(
                        200, {"document": doc, "report": analyze(doc, store.published)}
                    )
                else:
                    fields(
                        value,
                        ["workspace", "expected_revision", "key", "note", "document"],
                        ["workspace", "expected_revision", "key", "note", "document"],
                        "Save",
                    )
                    text(value["workspace"], 36, "Workspace")
                    text(value["key"], 64, "Save key")
                    text(value["note"], 500, "Revision note")
                    if type(value["expected_revision"]) is not int:
                        raise Invalid("Expected revision must be an integer")
                    number(
                        value["expected_revision"], 1, 999999999, "Expected revision"
                    )
                    self.reply(200, store.save(value))
            except Conflict as error:
                self.reply(409, {"error": str(error)})
            except Invalid as error:
                self.reply(400, {"error": str(error)})
            except Exception:
                self.reply(
                    500,
                    {
                        "error": "Save outcome may be uncertain. Retry the identical save key or reload the saved revision."
                    },
                )

    return Handler


def serve(port, database):
    Path(database).parent.mkdir(parents=True, exist_ok=True)
    store = Store(database)
    server = ThreadingHTTPServer(("127.0.0.1", port), handler_for(store))
    print(f"Palette Proof: http://127.0.0.1:{server.server_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
