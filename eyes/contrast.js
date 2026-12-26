// The sums: how far apart two colours are, and the nearest colour that is far enough.

/** Any "#abc", "#aabbcc", "rgb(…)" or common name, as [red, green, blue], or null. */
const NAMES = { white: '#ffffff', black: '#000000', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', gray: '#808080', grey: '#808080', silver: '#c0c0c0', navy: '#000080', teal: '#008080', maroon: '#800000', lime: '#00ff00', aqua: '#00ffff', cyan: '#00ffff', fuchsia: '#ff00ff', magenta: '#ff00ff', olive: '#808000', pink: '#ffc0cb', gold: '#ffd700', tomato: '#ff6347', crimson: '#dc143c', whitesmoke: '#f5f5f5', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9', darkgrey: '#a9a9a9', dimgray: '#696969', dimgrey: '#696969' };
export function colour(text) {
  let s = String(text).trim().toLowerCase(); s = NAMES[s] ?? s;
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (m) { const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*(1|1\.0+|100%)\s*)?\)$/.exec(s);
  return m ? m.slice(1, 4).map(Number).map((v) => Math.min(255, v)) : null;
}
export const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const straight = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const bent = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export const light = (c) => 0.2126 * straight(c[0]) + 0.7152 * straight(c[1]) + 0.0722 * straight(c[2]);

/** The official sum (WCAG): 1 is invisible, 21 is black on white. */
export function ratio(a, b) { const [lo, hi] = [light(a), light(b)].sort((x, y) => x - y); return (hi + 0.05) / (lo + 0.05); }

/** What different eyes need. The numbers and the reasons are from the W3C's own explanation. */
export const EYES = [
  { need: 3, name: 'Sharp eyes' },
  { need: 4.5, name: 'Around 80 years old' },
  { need: 7, name: 'Can’t see well, even with glasses' },
];

/* OKLab: a way to make a colour lighter or darker without it turning into a different colour. */
function toLab([r, g, b]) {
  const [x, y, z] = [r, g, b].map(straight);
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z), m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z), s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** The same colour at another lightness, with the colour turned down only as much as a screen needs. */
export function shade(c, L) {
  const [, a, b] = toLab(c), fits = (k) => fromLab([L, a * k, b * k]).every((v) => v >= -1e-4 && v <= 1.0001);
  let lo = 0, hi = 1;
  if (!fits(1)) { for (let i = 0; i < 24; i++) { const k = (lo + hi) / 2; if (fits(k)) lo = k; else hi = k; } hi = lo; }
  return fromLab([L, a * hi, b * hi]).map((v) => Math.round(bent(Math.min(1, Math.max(0, v)))));
}

/** The smallest change to one colour that makes it readable on the other, or null if none can. */
export function fix(move, stay, need = 4.5) {
  if (ratio(move, stay) >= need) return move;
  const from = toLab(move)[0]; let best = null;
  for (const way of [-1, 1]) for (let step = 1; step <= 1000; step++) {
    const L = from + way * step / 1000; if (L < 0 || L > 1) break;
    const c = shade(move, L);
    if (ratio(c, stay) >= need) { if (!best || step < best.step) best = { step, c }; break; }
  }
  return best && best.c;
}

/** Every rule in a stylesheet that sets both a text colour and a background, read simply. */
export function rules(css) {
  const out = [], names = new Map(), clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) if (!names.has(m[1])) names.set(m[1], m[2].trim());
  const look = (v, deep = 0) => { const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)$/.exec(v.trim()); return m && deep < 6 ? look(names.get(m[1]) ?? m[2] ?? '', deep + 1) : colour(v); };
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const get = (p) => { const all = [...m[2].matchAll(new RegExp(`(?:^|[;\\s])${p}\\s*:\\s*([^;]+)`, 'g'))]; return all.length ? all.at(-1)[1].replace('!important', '').trim() : null; };
    const text = get('color'), back = get('background-color') ?? get('background'); if (!text || !back) continue;
    const a = look(text), b = look(back) ?? back.split(/\s+/).map((w) => look(w)).find(Boolean) ?? null;
    if (a && b) out.push({ where: m[1].trim().replace(/\s+/g, ' ').slice(0, 90), text: a, back: b, ratio: ratio(a, b) });
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

export function csv(list, need = 4.5) {
  const q = (s) => { let t = String(s); if (/^[=+\-@]/.test(t)) t = `'${t}`; return `"${t.replaceAll('"', '""')}"`; };
  return '\ufeff' + [['Where', 'Text', 'Background', 'Contrast', 'Readable', 'Text that works', 'Background that works'], ...list.map((r) => { const t = fix(r.text, r.back, need), b = fix(r.back, r.text, need); return [r.where, hex(r.text), hex(r.back), (Math.floor(r.ratio * 100) / 100).toFixed(2), r.ratio >= need ? 'yes' : 'no', t ? hex(t) : '', b ? hex(b) : '']; })].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

export const show = (r) => (Math.floor(r * 10) / 10).toFixed(1);
