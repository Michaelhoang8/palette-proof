"""Use the colour check in a real browser, with two people open at once."""

import json
import os
import queue
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".runtime/browser"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        process = subprocess.Popen(
            [
                sys.executable,
                "run.py",
                "--port",
                "0",
                "--database",
                str(Path(folder) / "review.sqlite"),
            ],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
        )
        lines = queue.Queue()
        threading.Thread(
            target=lambda: [lines.put(line) for line in process.stdout], daemon=True
        ).start()
        page = None
        playwright = None
        browser = None
        try:
            line = lines.get(timeout=20)
            if not line.startswith("Palette Proof: http://127.0.0.1:"):
                raise RuntimeError(line)
            url = line.strip().split(" ", 2)[2]
            playwright = sync_playwright().start()
            browser = playwright.chromium.launch()
            context = browser.new_context(
                viewport={"width": 1440, "height": 1000}, reduced_motion="reduce"
            )
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            def ready(target):
                expect(target.locator(".review-pane")).to_have_attribute(
                    "aria-busy", "false"
                )
                expect(target.locator(".error")).to_have_count(0)

            page.goto(url)
            ready(page)
            page.screenshot(path=str(OUT / "desktop.png"))
            page.keyboard.press("Tab")
            expect(page.get_by_role("link", name="Skip to the colours")).to_be_focused()
            page.keyboard.press("Enter")
            expect(page.locator("#review-content")).to_be_focused()
            page.get_by_role("button", name="About the data", exact=True).click()
            expect(page.locator("dialog")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.locator("dialog")).not_to_be_visible()
            expect(
                page.get_by_role("button", name="About the data", exact=True)
            ).to_be_focused()
            page.evaluate(
                (ROOT / "web/node_modules/axe-core/axe.min.js").read_text(
                    encoding="utf-8"
                )
            )
            axe = page.evaluate(
                "async () => await axe.run({exclude: [['[data-contrast-specimen]']]}, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})"
            )
            (OUT / "axe-chrome.json").write_text(
                json.dumps(axe, indent=2), encoding="utf-8"
            )
            assert not axe["violations"], [v["id"] for v in axe["violations"]]

            peer = context.new_page()
            peer.goto(url)
            ready(peer)
            page.get_by_role("button", name="The colours", exact=True).click()
            page.get_by_label("Which one?", exact=True).select_option("color.white")
            page.get_by_label("Set it to", exact=True).fill("#c5bdd1")
            page.get_by_role("button", name="Try it", exact=True).click()
            ready(page)
            page.get_by_label("Why?", exact=True).fill(
                "Controlled browser test: edit a shared primitive."
            )
            page.get_by_role("button", name="Save", exact=True).click()
            expect(page.get_by_role("status")).to_contain_text("Saved as number 2")
            ready(page)
            peer.get_by_label("Text colour", exact=True).select_option(
                "text.secondary"
            )
            ready(peer)
            peer.get_by_label("Why?", exact=True).fill(
                "Controlled stale browser revision."
            )
            peer.get_by_role("button", name="Save", exact=True).click()
            expect(peer.get_by_role("alert")).to_contain_text("newer revision")

            page.get_by_role("button", name="What was saved", exact=True).click()
            with page.expect_download() as download:
                page.get_by_role("link", name="Download it").first.click()
            target = OUT / "saved-review.json"
            download.value.save_as(target)
            exported = json.loads(target.read_text(encoding="utf-8"))
            assert exported["revision"] == 2
            assert exported["document"]["tokens"]["color.white"]["value"] == "#c5bdd1"
            assert len(exported["report"]["pairs"]) == 18

            page.locator('input[type="file"]').set_input_files(
                {
                    "name": "duplicate.json",
                    "mimeType": "application/json",
                    "buffer": b'{"schema":1,"schema":1}',
                }
            )
            expect(page.get_by_role("alert")).to_contain_text("Duplicate JSON member")
            page.get_by_role("button", name="Go back to what I saved", exact=True).click()
            ready(page)
            page.get_by_role("button", name="Other checks", exact=True).click()
            page.get_by_label("Works without a mouse: what happened", exact=True).select_option(
                "observed_pass"
            )
            expect(page.get_by_role("alert")).to_contain_text("What you did and saw")
            keyboard_section = page.locator(".manual-checks > section").filter(
                has=page.get_by_role("heading", name="Works without a mouse", exact=True)
            )
            keyboard_section.get_by_label(
                "What you did and saw", exact=True
            ).fill("CI Chromium: skip link and dialog Escape/focus return tested.")
            ready(page)
            page.set_viewport_size({"width": 390, "height": 844})
            assert page.evaluate(
                "document.documentElement.scrollWidth <= window.innerWidth"
            )
            page.get_by_role("button", name="Look at it", exact=True).click()
            ready(page)
            assert page.evaluate(
                "document.documentElement.scrollWidth <= window.innerWidth"
            )
            # Import a legal object canvas and render its dependency details.
            canvas_doc = json.loads(
                (ROOT / "sources/study.json").read_text(encoding="utf-8")
            )
            canvas_doc["pairs"][0]["canvas"] = {
                "colorSpace": "srgb",
                "components": [23 / 255, 25 / 255, 31 / 255],
            }
            page.locator('input[type="file"]').set_input_files(
                {
                    "name": "canvas-object.json",
                    "mimeType": "application/json",
                    "buffer": json.dumps(canvas_doc).encode("utf-8"),
                }
            )
            expect(page.get_by_role("status")).to_contain_text(
                "Opened. It isn’t saved yet"
            )
            ready(page)
            page.get_by_text("How it’s worked out", exact=True).click()
            expect(page.get_by_label("What’s behind the background", exact=True)).to_have_value(
                json.dumps(canvas_doc["pairs"][0]["canvas"], separators=(",", ":"))
            )
            assert not errors, errors
            print("colour check works for two people, on a desktop and a phone")
        except BaseException:
            if page:
                try:
                    page.screenshot(
                        path=str(OUT / "failure.png"), full_page=True, timeout=5000
                    )
                    (OUT / "failure.html").write_text(page.content(), encoding="utf-8")
                except Exception:
                    pass
            raise
        finally:
            try:
                if browser:
                    browser.close()
            except Exception:
                pass
            try:
                if playwright:
                    playwright.stop()
            except Exception:
                pass
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)


if __name__ == "__main__":
    main()
