"""Takes the eye test on a desktop and a phone. FILM=file.webp also saves a short film of it."""

import io
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

PAGE = (Path(__file__).parent / "index.html").resolve().as_uri()


def main():
    film = os.environ.get("FILM")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width, height in ((1280, 960), (390, 844)):
            page = browser.new_page(
                viewport={"width": width, "height": height}, accept_downloads=True
            )
            errors, frames = [], []
            page.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
            page.goto(PAGE)
            page.evaluate("document.fonts.ready")

            def shot(ms, page=page, frames=frames, on=film and width == 1280):
                if on:
                    frames.append((page.screenshot(), ms))

            def to(n, page=page):
                page.evaluate(f"scrollTo(0, document.querySelectorAll('.box')[{n}].offsetTop - 24)")

            shot(1700)
            to(1)
            for n in range(6):
                bad = page.evaluate(f"ROUNDS[{n}][2] ? 1 : 0")
                wrong = n == 4
                if n in (0, 2, 4):
                    shot(900)
                page.locator(".pick").nth(1 - bad if wrong else bad).click()
                said = page.locator("#say").inner_text()
                assert said.startswith("It’s the other one" if wrong else "Yes"), said
                if n in (0, 2, 4):
                    shot(1300)
                if n < 5:
                    page.locator("#next").click()
            assert "5 of 6" in page.locator("#say").inner_text()
            to(2)
            for eye, lost in ((0, 23), (1, 39), (2, 117)):
                page.locator("#eyes button").nth(eye).click()
                page.wait_for_timeout(650)
                assert page.locator("#count").inner_text().startswith(f"{lost} of 166")
                assert page.locator(".line .lost").count() == lost
                shot(1300)
            assert page.locator(".line button").count() == 166
            page.locator(".line button").last.click()
            assert "Quasar" in page.locator("#about").inner_text() or "Semantic" in page.locator("#about").inner_text()
            to(3)
            page.wait_for_timeout(200)
            shot(1200)
            page.locator("#swap").click()
            page.wait_for_timeout(500)
            shot(1600)
            to(4)
            shot(1000)
            page.locator(".tips button").first.click()
            assert float(page.locator("#score").inner_text()) >= 4.5
            shot(1500)
            page.locator("#t1").fill("banana")
            assert "can’t read" in page.locator("#means").inner_text()
            page.locator("#css").fill(".buy{color:#fff;background:#f5821f}.ok{color:#000;background:#fff}")
            page.locator("#check").click()
            assert page.locator("#told").inner_text() == "1 of 2 are too faint."
            with page.expect_download() as event:
                page.locator("#save").click()
            assert ".buy" in Path(event.value.path()).read_text(encoding="utf-8-sig")
            assert page.locator("#kits tr").count() == 30
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            assert not errors, errors
            if frames:
                from PIL import Image

                pictures = [
                    Image.open(io.BytesIO(f)).convert("RGB").resize((960, 720), Image.LANCZOS)
                    for f, _ in frames
                ]
                pictures[0].save(
                    film,
                    save_all=True,
                    append_images=pictures[1:],
                    duration=[ms for _, ms in frames],
                    loop=0,
                    quality=72,
                    method=6,
                )
            page.close()
        browser.close()
    print("eye test page works on a desktop and a phone")


if __name__ == "__main__":
    main()
