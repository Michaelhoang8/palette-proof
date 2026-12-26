// Packs the page, the buttons and the lettering into one file: node eyes/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { colour, light, ratio } from './contrast.js';

const here = (p) => new URL(p, import.meta.url), text = (p) => readFileSync(here(p), 'utf8').replaceAll('\r\n', '\n');
const font = (n) => readFileSync(here(`fonts/${n}.woff2`)).toString('base64');

/** Faint buttons for the game, easiest first, each beside the most similar one that can be read. */
export function rounds(data) {
  const all = data.map((b) => ({ ...b, a: colour(b.text), b: colour(b.back) })).map((b) => ({ ...b, r: ratio(b.a, b.b) }));
  const used = new Set();
  return [['Quasar', 'warning'], ['Chota', 'success'], ['Element Plus', 'primary'], ['UIkit', 'danger'], ['Ant Design 4', 'primary'], ['Semantic UI', 'primary']].map(([kit, kind], k) => {
    const bad = all.findIndex((b) => b.kit === kit && b.kind === kind), x = all[bad]; let good = -1, best = Infinity;
    all.forEach((b, i) => { if (b.r < 4.5 || b.kit === kit || used.has(i) || Math.max(...b.b) - Math.min(...b.b) < 60) return; const d = Math.hypot(...b.b.map((v, j) => v - x.b[j])) + Math.abs(light(b.a) - light(x.a)) * 40; if (d < best) { best = d; good = i; } });
    used.add(good); return [bad, good, (k * 5 + 1) % 3 !== 1];
  });
}

export function page() {
  const data = JSON.parse(text('data.json')), kits = JSON.parse(text('kits.json')), bad = data.filter((b) => ratio(colour(b.text), colour(b.back)) < 4.5);
  const put = {
    CHART: font('chart'), TEXT: font('text'), DATA: JSON.stringify(data), ROUNDS: JSON.stringify(rounds(data)), VERSIONS: JSON.stringify(kits.map((k) => [k.name, k.version])),
    CODE: (text('contrast.js') + text('page/page.js')).replaceAll('export ', ''), ALL: String(data.length), KITS: String(kits.length), BAD: String(bad.length), BADSHARE: String(Math.round(bad.length / data.length * 100)), CLEAN: String(kits.length - new Set(bad.map((b) => b.kit)).size),
  };
  return text('page/source.html').replace(/@@([A-Z]+)@@/g, (_, k) => { if (!(k in put)) throw new Error(k); return put[k]; });
}

if (process.argv[1]?.endsWith('build.mjs')) writeFileSync(here('index.html'), page());
