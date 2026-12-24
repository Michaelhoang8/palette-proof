// Check all 56 languages and pack the page: node letters/build.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { check, flat } from "./check.js";
import { menusFor } from "./menus.js";

const here = (p) => new URL(p, import.meta.url),
  read = (p) => readFileSync(here(p), "utf8");

export function phrases() {
  const all = {};
  for (const f of readdirSync(here("phrases/")).sort()) if (f.endsWith(".json")) all[f.slice(0, -5)] = flat(JSON.parse(read(`phrases/${f}`)));
  return all;
}

export function study(all) {
  const menus = menusFor(all.en);
  return Object.fromEntries(Object.keys(all).filter((l) => l !== "en").map((l) => {
    const { done, total, faults } = check(all.en, all[l], menus);
    return [l, { done, total, faults: faults.map(({ key, level, kind, about }) => ({ key, level, kind, about })) }];
  }));
}

/** The page without its packed phrases, which compress differently from one Node version to the next. */
export function page(packed) {
  const code = ["check.js", "menus.js", "page/page.js"].map(read).join("\n").replace(/^import .*\n/gm, "").replace(/^export /gm, "");
  return read("page/source.html")
    .replace("@@TEXT@@", () => readFileSync(here("page/text.woff2")).toString("base64"))
    .replace("@@NAMES@@", () => read("names.json").trim())
    .replace("@@DATA@@", () => packed)
    .replace("@@CODE@@", () => code);
}

if (process.argv[1]?.endsWith("build.mjs")) {
  const all = phrases(),
    found = study(all),
    list = Object.values(found).flatMap((r) => r.faults);
  if (process.argv.includes("--names")) {
    const names = Object.fromEntries(Object.keys(found).map((l) => {
      // the region only matters where one language comes in two versions
      const base = l.split("-")[0],
        twins = Object.keys(found).filter((x) => x.split("-")[0] === base).length > 1,
        say = (inLang) => new Intl.DisplayNames([inLang], { type: "language", languageDisplay: "standard" }).of(twins ? l : base);
      return [l, [say(base), say("en")]];
    }));
    writeFileSync(here("names.json"), JSON.stringify(names, null, 1) + "\n");
  }
  writeFileSync(here("faults.json"), JSON.stringify(found, null, 1) + "\n");
  writeFileSync(here("index.html"), page(gzipSync(JSON.stringify(all), { level: 9 }).toString("base64")));
  const n = (f) => list.filter(f).length;
  console.log(Object.keys(found).length, "languages,", Object.values(found).reduce((a, r) => a + r.done, 0), "phrases,", n((f) => f.level === 1), "break the screen,", n((f) => f.level === 2), "mislead,", n((f) => f.level === 3), "slips, in", Object.values(found).filter((r) => r.faults.length).length, "languages");
}
