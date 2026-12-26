"""Draws the buttons of thirty popular design kits in a real browser and reads off their colours.

python eyes/measure.py            fetches each kit from npm (once) and writes eyes/data.json
python eyes/measure.py --check    does the same and complains if anything changed
"""

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
STORE = HERE.parent / ".runtime/kits"
# The padding keeps the first button out from under the mouse, which would light it up.
# Colours can be see-through, so each layer is laid over the one below, starting from white paper.
READ = """() => {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  return [...document.querySelectorAll('.t')].map((t) => {
    const button = t.firstElementChild, chain = [];
    let leaf = button; while (leaf.firstElementChild) leaf = leaf.firstElementChild;
    for (let e = leaf; e !== t; e = e.parentElement) chain.unshift(e);
    let back = [255, 255, 255], solid = 1;
    for (const e of chain) { const s = getComputedStyle(e); back = over(rgba(s.backgroundColor), back); solid *= +s.opacity; }
    const s = getComputedStyle(leaf), b = getComputedStyle(button), text = rgba(s.color); text[3] *= solid;
    const edge = parseFloat(b.borderTopWidth) && b.borderTopStyle !== 'none' ? over(rgba(b.borderTopColor), back) : null;
    return { text: hex(over(text, back)), back: hex(back), edge: edge && hex(edge), size: Math.round(parseFloat(s.fontSize) * 10) / 10, weight: +s.fontWeight, round: Math.min(24, parseFloat(b.borderTopLeftRadius) || 0), caps: s.textTransform === 'uppercase' };
  });
}"""


def fetch(package, version):
    folder = STORE / f"{package.replace('/', '__')}-{version}"
    if not folder.exists():
        folder.mkdir(parents=True)
        npm = shutil.which("npm")
        name = subprocess.run(
            [npm, "pack", f"{package}@{version}", "--silent"],
            cwd=folder,
            check=True,
            capture_output=True,
            text=True,
        ).stdout.split()[-1]
        with tarfile.open(folder / name) as archive:
            archive.extractall(folder, filter="data")
        (folder / name).unlink()
    top = [p for p in folder.iterdir() if p.is_dir()]
    return top[0]


def measure():
    kits, out = json.loads((HERE / "kits.json").read_text(encoding="utf-8")), []
    sheet = STORE / "sheet.html"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for kit in kits:
            homes = {kit["package"]: fetch(kit["package"], kit["version"])}
            homes |= {name: fetch(name, v) for name, v in kit.get("also", {}).items()}
            links = ""
            for css in kit["css"]:
                other = next((n for n in homes if css.startswith(n + "/")), None)
                file = homes[other] / css[len(other) + 1 :] if other else homes[kit["package"]] / css
                assert file.exists(), file
                links += f'<link rel="stylesheet" href="{file.as_uri()}">'
            body = "".join(f'<div class="t">{html}</div>' for _, html in kit["buttons"])
            sheet.write_text(
                f'<!doctype html><html {kit.get("page", "")}><head>{links}'
                "<style>*{transition:none!important;animation:none!important}</style></head>"
                f'<body {kit.get("page", "")} style="background:#fff;padding:90px">{body}</body></html>',
                encoding="utf-8",
            )
            page = browser.new_page(viewport={"width": 900, "height": 900}, color_scheme="light")
            page.goto(sheet.as_uri())
            page.wait_for_timeout(300)
            read = page.evaluate(READ)
            page.close()
            for (kind, _), style in zip(kit["buttons"], read, strict=True):
                out.append({"kit": kit["name"], "kind": kind, **style})
        browser.close()
    return out


def main():
    lines = ",\n".join(json.dumps(row) for row in measure())
    text, file = f"[\n{lines}\n]\n", HERE / "data.json"
    if "--check" in sys.argv:
        assert file.read_text(encoding="utf-8") == text, "The buttons no longer match data.json"
        print("every button still has the colours in data.json")
    else:
        file.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
