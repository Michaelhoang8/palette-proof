import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { colour, csv, fix, hex, light, ratio, rules, shade } from './contrast.js';
import { page, rounds } from './build.mjs';

const data = JSON.parse(readFileSync(new URL('data.json', import.meta.url)));
const all = data.map((b) => ({ ...b, a: colour(b.text), b: colour(b.back) })).map((b) => ({ ...b, r: ratio(b.a, b.b) }));

test('colours are read the way a browser reads them', () => {
  assert.deepEqual(colour('#ABC'), [170, 187, 204]); assert.deepEqual(colour('rgb(1, 2, 300)'), [1, 2, 255]); assert.deepEqual(colour(' Tomato '), [255, 99, 71]);
  assert.equal(colour('rgba(0,0,0,.5)'), null); assert.equal(colour('banana'), null);
});

test('contrast matches the published examples', () => {
  assert.equal(ratio([0, 0, 0], [255, 255, 255]), 21); assert.equal(ratio([9, 9, 9], [9, 9, 9]), 1);
  // #777 on white is the well known near miss, and #767676 is the lightest grey that works.
  assert.ok(ratio(colour('#777'), colour('#fff')) < 4.5); assert.ok(ratio(colour('#767676'), colour('#fff')) >= 4.5);
});

test('when white writing fails, black always works', () => {
  for (let i = 0; i < 4096; i++) { const c = [i >> 8, (i >> 4) & 15, i & 15].map((v) => v * 17); if (ratio(c, [255, 255, 255]) < 4.5) assert.ok(ratio(c, [0, 0, 0]) >= 4.5, hex(c)); }
});

test('the counts on the page', () => {
  const bad = all.filter((b) => b.r < 4.5);
  assert.equal(all.length, 166); assert.equal(bad.length, 39); assert.equal(new Set(bad.map((b) => b.kit)).size, 14);
  assert.ok(bad.every((b) => light(b.a) > 0.8)); assert.ok(bad.every((b) => ratio([0, 0, 0], b.b) >= 4.5));
  assert.equal(bad.filter((b) => b.r > 4.49).length, 1);
});

test('a fix always works, and is about as small as it can be', () => {
  for (const b of all) {
    const c = fix(b.b, b.a); assert.ok(c && ratio(c, b.a) >= 4.5, `${b.kit} ${b.kind}`);
    if (b.r < 4.5) assert.ok(ratio(c, b.a) < 4.62, `${b.kit} ${b.kind} ${ratio(c, b.a)}`); else assert.equal(c, b.b);
  }
  // Middling grey on middling grey still has a way out, but nothing reaches 21.
  assert.equal(fix([128, 128, 128], [130, 130, 130], 21), null);
});

test('changing the lightness keeps the colour', () => {
  assert.deepEqual(shade([255, 0, 0], 0), [0, 0, 0]); const c = shade(colour('#409eff'), 0.5); assert.ok(c[2] > c[1] && c[1] > c[0], hex(c));
});

test('a stylesheet is read rule by rule', () => {
  const found = rules(`:root { --brand: #f5821f; } /* .no { color: red; background: red } */
    .buy, .sell { color: white !important; background: var(--brand) url(x.png) no-repeat; } .fine{color:#000;background-color:#fff}
    .half { color: #333 } @media (min-width: 9em) { .deep { background: #eee; color: #ddd } } .old { background-color: transparent; color: #fff }`);
  assert.deepEqual(found.map((r) => r.where), ['.deep', '.buy, .sell', '.fine']);
  const rows = csv(found).trim().split('\r\n'); assert.equal(rows.length, 4); assert.match(rows[1], /"no"/); assert.match(csv([{ where: '=1+1', text: [0, 0, 0], back: [255, 255, 255], ratio: 21 }]), /"'=1\+1"/);
});

test('each round has one faint button and one that can be read', () => {
  const seen = rounds(data).map(([bad, good]) => { assert.ok(all[bad].r < 4.5 && all[good].r >= 4.5); return good; });
  assert.equal(new Set(seen).size, 6);
});

test('the committed page is current', () => {
  assert.equal(page(), readFileSync(new URL('index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
});
