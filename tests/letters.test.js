import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { page, phrases, study } from "../letters/build.mjs";
import { check, csv, flat, numbers, phrase, readPo, unpaired } from "../letters/check.js";

const read = (p) => readFileSync(new URL(`../letters/${p}`, import.meta.url), "utf8"),
  all = phrases(),
  kinds = (from, to) => phrase(from, to).map((f) => f.kind);

test("each kind of mistake is found, and a sound phrase is left alone", () => {
  assert.deepEqual(kinds("Hi {{name}}", "Hola {{name}}"), []);
  assert.deepEqual(kinds("Up to {{max}} letters", "Hasta {{mix}} letras"), ["Wrong blank"]);
  assert.deepEqual(kinds("Delete %d files", "Supprimer les fichiers"), ["Missing blank"]);
  assert.deepEqual(kinds("%1$s of %2$s", "%2$s / %1$s"), []);
  assert.deepEqual(kinds("Try <a>again</a>", "Essayez encore"), ["Missing link or button"]);
  assert.deepEqual(kinds("Try <a>again</a>", "</a>Encore<a>"), ["Broken link or button"]);
  assert.deepEqual(kinds("A <b>big</b> one", "Un grand"), ["Missing emphasis"]);
  assert.deepEqual(kinds("Must be 22 letters", "Doit avoir la bonne longueur"), ["Missing number"]);
  assert.deepEqual(kinds("Arrow", "Cтрелка"), ["Look-alike letter"]);
  assert.deepEqual(kinds("Colour", "Couleur "), ["Stray space"]);
  assert.deepEqual(kinds("Move the canvas", "Move the canvas"), ["Still in English"]);
  assert.deepEqual(kinds("100% sure", "100 % sûr"), []);
});

test("numbers count in any script", () => {
  assert.deepEqual(numbers("১৪ দিন, ٢٢, २२, 7"), ["14", "22", "22", "7"]);
  assert.deepEqual(kinds("22 characters", "২২ অক্ষর"), []);
});

test("tags must close in order", () => {
  assert.equal(unpaired("<a><b>x</b></a>"), false);
  assert.equal(unpaired("<a><b>x</a></b>"), true);
  assert.equal(unpaired("<br/>"), true);
});

test("damage planted in thousands of real phrases is all found", () => {
  const plant = { "Missing blank": (s) => s.replace(/\{\{\w+\}\}/, ""), "Wrong blank": (s) => s.replace(/\{\{\w/, "{{zz"), "Missing link or button": (s) => s.replace(/<\/\w+>/, "") };
  let tried = 0;
  for (const l of ["de-DE", "fr-FR", "ja-JP", "ko-KR", "pl-PL", "uk-UA", "zh-CN"])
    for (const [k, to] of Object.entries(all[l])) {
      const from = all.en[k];
      if (!to || !from || phrase(from, to).length) continue;
      for (const [kind, harm] of Object.entries(plant)) {
        const bad = harm(to);
        if (bad === to || (kind === "Missing link or button" && /<\/(bold|br)>/.test(to.match(/<\/\w+>/)[0]))) continue;
        tried++;
        assert.ok(kinds(from, bad).includes(kind), `${l} ${k} ${kind}`);
      }
    }
  assert.ok(tried > 200, String(tried));
});

test("an English file checked against itself has only untranslated phrases", () => {
  assert.deepEqual([...new Set(check(all.en, all.en).faults.map((f) => f.kind))], ["Still in English"]);
});

test("two menu items with one name are found once", () => {
  const { faults } = check({ a: "Bar chart", b: "Radar chart", c: "Line" }, { a: "กราฟ", b: "กราฟ", c: "เส้น" }, [["a", "b", "c"], ["a", "b"]]);
  assert.deepEqual(faults.map((f) => [f.key, f.kind]), [["b", "Two choices, one name"]]);
});

test("JSON and gettext files are read", () => {
  assert.deepEqual(flat({ a: { b: "x", c: { d: "y" } }, n: 3 }), { "a.b": "x", "a.c.d": "y" });
  const po = readPo('msgid ""\nmsgstr "Language: es\\n"\n\n#: x.c\nmsgctxt "menu"\nmsgid "Open \\"%s\\""\nmsgstr ""\n"Abrir "\n"%d"\n\n#, fuzzy\nmsgid "Old"\nmsgstr "Viejo"\n\nmsgid "%d file"\nmsgid_plural "%d files"\nmsgstr[0] "%d archivo"\nmsgstr[1] "archivos"\n');
  assert.deepEqual(po.target, { 'menu / Open "%s"': "Abrir %d", "%d file [0]": "%d archivo", "%d file [1]": "archivos" });
  assert.deepEqual(check(po.source, po.target).faults.map((f) => f.kind), ["Wrong blank", "Missing blank"]);
});

test("a spreadsheet cannot be made to run a formula", () => {
  assert.equal(csv([["=1+1", 'a "b", c']]), '\ufeff"\'=1+1","a ""b"", c"\r\n');
});

test("the published mistakes and page are current", () => {
  assert.deepEqual(study(all), JSON.parse(read("faults.json")));
  const html = read("index.html"),
    packed = html.match(/PACKED="([^"]+)"/)[1];
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(packed, "base64"))), all);
  assert.equal(page(packed), html);
});
