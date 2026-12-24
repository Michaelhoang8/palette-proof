// Finds the mistakes in a translation that can be found without speaking the language.

const HOLES = /\{\{\s*[\w.]+\s*\}\}|\$\{\s*[\w.]+\s*\}|%\(\w+\)[sdif]|%\d+\$[sd]|%[sdif](?![\w])|\{\s*[\w.]+\s*\}/g; // {{name}} ${name} %(name)s %1$s %s {name}
const TAGS = /<\/?[A-Za-z][\w-]*\s*\/?>/g;
const WORD = /[\p{L}\p{M}]+/gu;
const ALPHABETS = { Latin: /\p{Script=Latin}/u, Cyrillic: /\p{Script=Cyrillic}/u, Greek: /\p{Script=Greek}/u };

const holes = (s) => (s.match(HOLES) ?? []).map((h) => h.replace(/\s/g, "")).sort();
const without = (a, b) => {
  const left = [...b];
  return a.filter((x) => {
    const i = left.indexOf(x);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
};
/** Digits in any script, as plain numbers, so that ১৪ counts as 14. */
const digit = (c) => {
  let n = 0;
  for (let p = c.codePointAt(0); n < 9 && /\p{Nd}/u.test(String.fromCodePoint(p - 1)) && digitRun(p - 1) === digitRun(p); p--) n++;
  return n;
};
const digitRun = (p) => Math.floor((p - (p < 0x660 ? 0x30 : p >= 0xff10 ? 0xff10 : [0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0, 0x1810].filter((z) => z <= p).at(-1))) / 10);
export const numbers = (s) =>
  (s.replace(HOLES, "").match(/\p{Nd}+/gu) ?? []).map((n) => String(Number([...n].map(digit).join("")))).sort();

/** Opening and closing tags must pair up, or the page shows raw brackets or loses the link. */
export function unpaired(s) {
  const open = [];
  for (const t of s.match(TAGS) ?? []) {
    if (/\/\s*>$/.test(t)) return true;
    const name = t.replace(/[<>/\s]/g, "");
    if (!t.startsWith("</")) open.push(name);
    else if (open.pop() !== name) return true;
  }
  return open.length > 0;
}

/** Everything wrong with one phrase. `level` 1 breaks the screen, 2 misleads the reader, 3 is a slip. */
export function phrase(from, to) {
  const out = [],
    say = (level, kind, about) => out.push({ level, kind, about });
  if (!to) return out;
  const lost = without(holes(from), holes(to)),
    odd = without(holes(to), holes(from));
  if (lost.length && odd.length) say(1, "Wrong blank", `${odd.join(", ")} should be ${lost.join(", ")}, so the reader sees the code itself`);
  else if (lost.length) say(1, "Missing blank", `${lost.join(", ")} is gone, so the reader never gets that detail`);
  else if (odd.length) say(1, "Wrong blank", `${odd.join(", ")} is not in the original, so the reader sees the code itself`);
  const tags = (s) => (s.match(TAGS) ?? []).map((t) => t.replace(/\s/g, "")).sort(),
    gone = without(tags(from), tags(to));
  const names = [...new Set(gone.map((t) => t.replace(/[</>]/g, "")))],
    clicks = names.filter((n) => !/^(b|i|u|br|em|bold|strong|italic)$/i.test(n));
  if (clicks.length) say(1, "Missing link or button", `${clicks.join(", ")} is gone or half gone, so there is nothing to click`);
  else if (names.length) say(3, "Missing emphasis", `${names.join(", ")} is gone`);
  else if (unpaired(to) && !unpaired(from)) say(1, "Broken link or button", "the tags are in the wrong order");
  const missing = without(numbers(from), numbers(to));
  if (missing.length && !lost.length) say(2, "Missing number", `${missing.join(", ")} is not in the translation`);
  for (const w of to.match(WORD) ?? []) {
    const mix = Object.keys(ALPHABETS).filter((a) => ALPHABETS[a].test(w));
    if (mix.length > 1) say(3, "Look-alike letter", `“${w}” mixes ${mix.join(" and ")} letters, so searching for the word fails`);
  }
  if (/^\s|\s$/.test(to) && !/^\s|\s$/.test(from)) say(3, "Stray space", "a space at the start or end");
  if (to === from && (from.match(/[A-Za-z]{3,}/g) ?? []).length >= 3) say(3, "Still in English", "the same words as the original");
  return out;
}

/** Check a whole language. `menus` lists groups of phrases that sit side by side and so must all differ. */
export function check(source, target, menus = []) {
  const faults = [],
    keys = Object.keys(source).filter((k) => source[k]);
  let done = 0;
  for (const k of keys) {
    if (!target[k]) continue;
    done++;
    for (const f of phrase(source[k], target[k])) faults.push({ key: k, from: source[k], to: target[k], ...f });
  }
  for (const group of menus) {
    const seen = new Map();
    for (const k of group) {
      if (!target[k] || !source[k]) continue;
      const word = target[k].trim().toLowerCase(),
        other = seen.get(word);
      if (other && source[other].toLowerCase() !== source[k].toLowerCase() && !faults.some((f) => f.key === k && f.level === 2))
        faults.push({ key: k, from: source[k], to: target[k], level: 2, kind: "Two choices, one name", about: `“${source[other]}” and “${source[k]}” have the same name, so the menu shows it twice` });
      else seen.set(word, k);
    }
  }
  faults.sort((a, b) => a.level - b.level);
  return { total: keys.length, done, faults };
}

// ---- reading files -------------------------------------------------------------------------------------

/** Nested JSON as one flat list of phrases. */
export function flat(tree, at = "") {
  const out = {};
  for (const [k, v] of Object.entries(tree)) {
    if (v && typeof v === "object") Object.assign(out, flat(v, `${at}${k}.`));
    else if (typeof v === "string") out[at + k] = v;
  }
  return out;
}

/** A gettext .po file: the original is the key. Plural forms are checked against the plural original. */
export function readPo(text) {
  const source = {},
    target = {},
    words = (s) => JSON.parse(`"${s}"`);
  let entry = {},
    field = null;
  const close = () => {
    if (entry.msgid && !entry.fuzzy) {
      const id = (entry.msgctxt ? `${entry.msgctxt} / ` : "") + entry.msgid;
      for (const [f, v] of Object.entries(entry)) {
        if (!f.startsWith("msgstr")) continue;
        const n = f.match(/\d+/)?.[0],
          k = n === undefined ? id : `${id} [${n}]`;
        source[k] = n && n !== "0" ? entry.msgid_plural : entry.msgid;
        target[k] = v;
      }
    }
    entry = {};
    field = null;
  };
  for (const raw of `${text}\n`.split(/\r?\n/)) {
    const line = raw.trim(),
      m = line.match(/^(msgctxt|msgid_plural|msgid|msgstr(?:\[\d+\])?)\s+"(.*)"$/);
    if (!line) close();
    else if (line.startsWith("#")) {
      if (field) close();
      if (/^#,.*fuzzy/.test(line)) entry.fuzzy = true;
    } else if (m) {
      if ((m[1] === "msgid" && entry.msgid !== undefined) || (m[1] === "msgctxt" && field)) close();
      entry[(field = m[1])] = words(m[2]);
    } else if (field && /^".*"$/.test(line)) entry[field] += words(line.slice(1, -1));
  }
  close();
  return { source, target };
}

export const csv = (rows) => "\ufeff" + rows.map((r) => r.map((c) => (/[",\n]/.test(c) || /^[=+@-]/.test(c) ? `"${(/^[=+@-]/.test(c) ? "'" : "") + String(c).replaceAll('"', '""')}"` : c)).join(",")).join("\r\n") + "\r\n";
