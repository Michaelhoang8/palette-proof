import copy
import json
from pathlib import Path
import unittest

from scripts.verify_browser_exports import canonical, published, sha, verify_export


class BrowserExportOracleTests(unittest.TestCase):
    def test_actual_export_and_rehashed_mutations(self):
        source = published()
        original = json.loads(
            Path("evidence/browser-revision-4.json").read_text(encoding="utf-8")
        )
        verify_export(original, source)
        mutations = [
            lambda r: r["pairs"][0].update(ratio=1),
            lambda r: r["pairs"][0].update(outcome="below_ratio"),
            lambda r: r["manual"]["keyboard"].update(note="Unrecorded claim"),
            lambda r: r["tokens"]["text.light"].update(chain=["text.light"]),
            lambda r: r["counts"].update(meets_ratio=999),
        ]
        for change in mutations:
            value = copy.deepcopy(original)
            change(value["report"])
            value["report_sha256"] = sha(canonical(value["report"]))
            with self.assertRaises(AssertionError):
                verify_export(value, source)


if __name__ == "__main__":
    unittest.main()
