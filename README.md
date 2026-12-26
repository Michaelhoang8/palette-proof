# Palette Proof

Most people never notice the button their grandmother can’t read. This project finds it, and other design mistakes that only show up for somebody else.

<p align="center"><img src="eyes/film.webp" alt="An optician’s eye chart made of real website buttons. The faint ones blur away, then come back when their white writing turns black" width="100%"></p>

**Download the repo and open [`eyes/index.html`](eyes/index.html) in a browser.** Nothing to install.

| Try this | What it does |
| --- | --- |
| **Which one’s too faint?** | Two real buttons, about the same colour. Spot the one an eighty year old would struggle with. |
| **Borrow somebody’s eyes** | 166 buttons from 30 kits people build websites with, as an eye chart. 39 are too faint. |
| **It’s the white writing** | All 39 have white or nearly white writing on something bright. Turn it black and every one passes. |
| **Test your colours** | Pick two colours and get the smallest change that works, or paste a whole CSS file and download the list. |

There’s more in here: [what breaks when an app is translated](#lost-in-the-post) and [a colour check for a whole design](#colour-check).

<details>
<summary>How it works, and its limits</summary>

- [`eyes/measure.py`](eyes/measure.py) fetches each kit from npm at a fixed version, draws its own buttons in a real browser and reads the colours off them. `--check` does it again and complains if anything moved.
- Contrast runs from 1 to 21. The rule most accessibility laws use (WCAG AA) asks for 4.5, which [the W3C explains](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html) as what eyes have usually lost by around 80.
- When a colour fails, [`eyes/contrast.js`](eyes/contrast.js) makes it lighter or darker a thousandth at a time, without changing what colour it is, until it passes.
- These are the kits’ starting colours. Most let you change them. Hovering, links and dark themes aren’t here.
- One of the 39 misses by less than a hundredth.
- The CSS reader is a simple one. It only sees colours set in the same rule, so it can miss some.
</details>

## Lost in the post

<p align="center"><img src="docs/screenshots/letters.webp" alt="Fifty-six postage stamps, one for each language, some with a red postmark counting mistakes. Opening one shows the broken phrases" width="100%"></p>

An app gets translated by people working from a spreadsheet. They can't see the screen, and the person who approves it usually can't read it. So a blank gets renamed or a button loses its tag, and nobody notices.

This checker finds those mistakes without knowing the language. I ran it on the **27,268 translated phrases, in 56 languages**, of Excalidraw, a popular open-source drawing app.

**Download the repo and open [`letters/index.html`](letters/index.html) in a browser.** Nothing to install. You can check your own JSON or gettext files there too, and they never leave your computer.

| What it found | |
|---|---|
| **24** break the screen | In Spanish, a limit reads "máximo {{mix}} caracteres" instead of showing the number. In Arabic and Hebrew, the crash page tells people to press a button that isn't there. |
| **7** mislead | In Thai, "Bar chart" and "Radar chart" have the same name in one menu. |
| **25** are slips | In Russian, the word for "arrow" starts with a Latin C, so searching for it fails. |

<details>
<summary>How it works, and its limits</summary>

- Each translation is compared with the original for its shape: blanks to fill in, links and buttons, numbers in any script, mixed alphabets, stray spaces, and menus where two choices read the same.
- To test it, the test suite damages hundreds of correct phrases in seven languages. Every planted mistake has to be found.
- It can't judge whether a translation is good, natural or polite. Only a speaker can.
- The app only offers languages that are at least 85% translated. Eight of the 24 broken phrases are in languages people can pick today: Arabic, Hebrew, Persian, Spanish and Hindi. The other 16 are in Sinhala, which isn't offered yet.
- `node letters/build.mjs` runs it all again in a second.
- Phrases are from [Excalidraw](https://github.com/excalidraw/excalidraw) as of 22 December 2026, under its [MIT licence](letters/phrases/LICENSE). This project isn't connected to it.
</details>

## Colour check

<p align="center"><img src="docs/screenshots/colour-check.webp" alt="A blue link on dark grey, scored 1.38 and marked too faint, with settings to change it" width="100%"></p>

For checking a whole design and not just one button. It starts with the 134 colours the Government of Canada publishes for its websites, in 18 places I made up, like a link on dark grey. Change one colour and see everywhere it moved.

It’s a React and TypeScript page with a small Python server. It needs Python 3.11 or newer, and Node 24.

```sh
npm --prefix web ci
npm --prefix web run build
python run.py
```

Then open http://127.0.0.1:8904.

<details>
<summary>How it works, and its limits</summary>

- Some colours are set to follow another. It keeps track, so changing one shows every place that follows it.
- Every save is kept with a note saying why, and nothing is overwritten. If two people have it open, the second to save is told.
- See-through colours are laid over what’s behind them first.
- There’s a page for the things a computer can’t check, like whether it works without a mouse. It won’t let you tick one without saying what you did.
- The contrast sums are written twice, in Python and in JavaScript, and compared on 2,000 random pairs.
- It opens colour files in the DTCG format that design tools export, or its own.
- The 18 places are examples, so none of this says a government website is hard to read.
- Tests: `python -m unittest discover -s tests`, `node --test` and `python scripts/browser_checks.py`.
</details>

## Where it comes from

- Buttons: 30 open-source kits, listed with their versions and licences in [`eyes/kits.json`](eyes/kits.json). I’m not connected to any of them.
- Colours: [GC Design System tokens](https://design-system.canada.ca/en/styles/colour/) 1.6.0, MIT.
- Phrases: Excalidraw, MIT, credited [above](#lost-in-the-post).
- Fonts: Rokkitt and Schibsted Grotesk, SIL Open Font License. Code is [MIT](LICENSE).
