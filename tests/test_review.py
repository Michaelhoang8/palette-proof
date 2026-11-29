import copy
import json
import math
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

from proof.analysis import analyze, contrast, luminance, resolve, threshold
from proof.contract import Invalid, color, decode, document, import_dtcg
from proof.server import handler_for
from proof.source import initial_document, published_tokens
from proof.store import Conflict, Store


class ColorTests(unittest.TestCase):
    def test_published_source_and_alias_extraction(self):
        tokens = published_tokens()
        self.assertEqual(len(tokens), 134)
        self.assertEqual(tokens["text.light"]["value"], "{color.white}")
        report = analyze(initial_document(), tokens)
        self.assertEqual(len(report["published_tokens_unchanged"]), 134)
        self.assertEqual(
            report["counts"], {"meets_ratio": 13, "below_ratio": 4, "not_applicable": 1}
        )

    def test_color_and_numeric_bounds(self):
        self.assertEqual(color("#fff"), [1, 1, 1, 1])
        self.assertEqual(color("#0000"), [0, 0, 0, 0])
        for value in [
            None,
            "red",
            "rgba(0,0,0,.5)",
            "#fffff",
            {"colorSpace": "display-p3", "components": [1, 0, 0]},
            {"colorSpace": "srgb", "components": [True, 0, 0]},
            {"colorSpace": "srgb", "components": [10**300, 0, 0]},
            {"colorSpace": "srgb", "components": [math.nan, 0, 0]},
        ]:
            with self.subTest(value=str(value)[:50]), self.assertRaises(Invalid):
                color(value)

    def test_standard_endpoints_and_compositing(self):
        self.assertEqual(luminance([0, 0, 0]), 0)
        self.assertEqual(luminance([1, 1, 1]), 1)
        self.assertEqual(contrast(color("#fff"), color("#000"), color("#fff"))[0], 21)
        ratio, fg, bg = contrast(
            color("#ffffff80"), color("transparent"), color("#000")
        )
        self.assertEqual(bg, [0, 0, 0, 1])
        self.assertEqual(fg, [128 / 255] * 3 + [1])
        self.assertAlmostEqual(ratio, 5.317210002277984, places=12)
        doc = initial_document()
        baseline = analyze(doc)["pairs"][0]
        doc["pairs"][0]["canvas"] = {
            "colorSpace": "srgb",
            "components": [23 / 255, 25 / 255, 31 / 255],
        }
        self.assertEqual(analyze(doc)["pairs"][0], baseline)

    def test_thresholds_do_not_round_and_css_point_boundary(self):
        doc = initial_document()
        pair = doc["pairs"][0]
        for size, weight, expected in [
            (18.5, 700, 4.5),
            (56 / 3, 700, 3),
            (23.999, 400, 4.5),
            (24, 400, 3),
        ]:
            pair.update(font_size=size, font_weight=weight)
            self.assertEqual(threshold(pair)[0], expected)
        pair.update(
            font_size=16,
            font_weight=400,
            foreground="study.ratio",
            background="color.black",
        )
        for target, outcome in [(4.499, "below_ratio"), (4.501, "meets_ratio")]:
            encoded = 1.055 * (((target - 1) * 0.05) ** (1 / 2.4)) - 0.055
            doc["tokens"]["study.ratio"] = {
                "value": {"colorSpace": "srgb", "components": [encoded] * 3}
            }
            result = analyze(doc)["pairs"][0]
            self.assertEqual(f"{result['ratio']:.2f}", "4.50")
            self.assertEqual(result["outcome"], outcome)

    def test_alias_failures_and_cached_depth_limit(self):
        for tokens in [
            {"a": {"value": "{a}"}},
            {"a": {"value": "{b}"}, "b": {"value": "{a}"}},
            {"a": {"value": "{missing}"}},
        ]:
            with self.assertRaises(Invalid):
                resolve(tokens)
        chain = {
            f"t{i}": {"value": "#fff" if i == 0 else "{t" + str(i - 1) + "}"}
            for i in range(65)
        }
        with self.assertRaises(Invalid):
            resolve(chain)

    def test_alias_edit_reports_transitive_impact(self):
        doc = initial_document()
        before = analyze(doc)
        doc["tokens"]["color.white"]["value"] = "#777"
        after = analyze(doc, published_tokens())
        self.assertNotEqual(before["pairs"][0]["ratio"], after["pairs"][0]["ratio"])
        self.assertEqual(
            after["pairs"][0]["foreground_chain"], ["text.light", "color.white"]
        )
        self.assertNotIn("color.white", after["published_tokens_unchanged"])

    def test_document_rejects_unsupported_and_malformed_inputs(self):
        mutations = [
            lambda d: d.update(schema=True),
            lambda d: d.update(extra=True),
            lambda d: d["pairs"][0].update(canvas="#fff0"),
            lambda d: d["pairs"][0].update(kind=[]),
            lambda d: d["pairs"][0].update(font_weight=10**1000),
            lambda d: d["manual"]["keyboard"].update(status="observed_pass", note=""),
            lambda d: d["tokens"].update({"a;style": {"value": "#fff"}}),
        ]
        for mutate in mutations:
            doc = initial_document()
            mutate(doc)
            with self.assertRaises(Invalid):
                document(doc)

    def test_strict_json_duplicate_nonfinite_and_trailing(self):
        for raw in [
            b'{"x":1,"x":2}',
            b"{}{}",
            b'{"x":NaN}',
            b'{"x":Infinity}',
            b"\xff",
            b"[" * 1200,
        ]:
            with self.assertRaises(Invalid):
                decode(raw)

    def test_dtcg_subset_inherited_type_and_alias(self):
        tokens = import_dtcg(
            {
                "$type": "color",
                "base": {"$value": {"colorSpace": "srgb", "components": [1, 0, 0]}},
                "alias": {"$value": "{base}"},
            }
        )
        self.assertEqual(resolve(tokens)["alias"]["rgba"], [1, 0, 0, 1])
        for raw in [
            {"$extends": "base"},
            {"a.b": {"$value": "#fff", "$type": "color"}},
            {"a": {"$type": "dimension", "$value": 16}},
            {"a": {"$value": "#fff", "$type": "color", "$extensions": {}}},
        ]:
            with self.assertRaises(Invalid):
                import_dtcg(raw)


class PersistenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.store = Store(Path(self.temp.name) / "review.sqlite")
        head = self.store.read()
        self.request = {
            "workspace": head["workspace"],
            "expected_revision": 1,
            "key": "test-save",
            "note": "Controlled fixture",
            "document": head["document"],
        }

    def test_save_retry_and_key_mismatch(self):
        first = self.store.save(self.request)
        replay = self.store.save(self.request)
        self.assertEqual(first["revision"], 2)
        self.assertTrue(replay["replayed"])
        self.assertEqual(len(self.store.history()), 2)
        self.request["note"] = "Changed request"
        with self.assertRaises(Conflict):
            self.store.save(self.request)

    def test_concurrent_revision_fence(self):
        def save(key):
            request = copy.deepcopy(self.request)
            request["key"] = key
            try:
                return self.store.save(request)["revision"]
            except Conflict:
                return "conflict"

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(save, ["first", "second"]))
        self.assertCountEqual(results, [2, "conflict"])
        self.assertEqual(len(self.store.history()), 2)

    def test_failed_commit_rolls_back_receipt_and_revision(self):
        def fail(_):
            raise OSError("Controlled precommit failure")

        with self.assertRaises(OSError):
            self.store.save(self.request, fail)
        self.assertEqual(self.store.read()["revision"], 1)
        self.assertFalse(self.store.save(self.request)["replayed"])

    def test_reopen_integrity_and_immutable_history(self):
        self.store.save(self.request)
        self.assertEqual(Store(self.store.path).read()["revision"], 2)
        with self.store.connect() as db:
            with self.assertRaises(Exception):
                db.execute("UPDATE revisions SET note='changed'")
            db.execute("DROP TRIGGER immutable_revision_update")
            db.execute("UPDATE revisions SET document='{}' WHERE revision=2")
        with self.assertRaises(Invalid):
            self.store.read()

    def test_workspace_fence(self):
        self.request["workspace"] = "different-workspace"
        with self.assertRaises(Conflict):
            self.store.save(self.request)

    def test_actual_http_contract_and_export(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(self.store))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:

            def call(method, path, payload=None, headers=None):
                connection = HTTPConnection(*server.server_address, timeout=3)
                body = (
                    payload
                    if isinstance(payload, bytes)
                    else json.dumps(payload).encode()
                    if payload is not None
                    else None
                )
                connection.request(
                    method, path, body, headers or {"Content-Type": "application/json"}
                )
                response = connection.getresponse()
                answer = response.status, response.getheaders(), response.read()
                connection.close()
                return answer

            status, _, body = call("POST", "/api/save", self.request)
            self.assertEqual(status, 200, body)
            status, headers, body = call("GET", "/api/revisions/2/export")
            self.assertEqual(status, 200)
            self.assertIn("attachment", dict(headers)["Content-Disposition"])
            self.assertEqual(json.loads(body)["revision"], 2)
            for payload in [b"{}{}", b'{"schema":1,"schema":1}', b'{"schema":NaN}']:
                self.assertEqual(call("POST", "/api/analyze", payload)[0], 400)
            self.assertEqual(
                call("GET", "/api/current", headers={"Host": "evil.test"})[0], 400
            )
            self.assertEqual(
                call(
                    "POST",
                    "/api/analyze",
                    {},
                    {"Content-Type": "application/json", "Origin": "https://evil.test"},
                )[0],
                403,
            )
            for path in [
                "/.git/config",
                "/proof/store.py",
                "/api/revisions/99999999999999999999",
                "/assets/../run.py",
            ]:
                self.assertEqual(call("GET", path)[0], 404)
            self.assertEqual(call("GET", "/fonts/display.ttf")[0], 200)
            self.assertEqual(call("GET", "/graph/")[0], 200)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
