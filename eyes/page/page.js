const $ = (s) => document.querySelector(s);
const B = DATA.map((b) => { const text = colour(b.text), back = colour(b.back); return { ...b, text, back, ratio: ratio(text, back) }; });
const two = (r) => (Math.floor(r * 100) / 100).toFixed(2);

/** One button, drawn the way its kit draws it, at any size. */
function draw(b, px, over = {}) {
  const s = document.createElement('span'), text = over.text ?? b.text, back = over.back ?? b.back; s.className = 'kit'; s.textContent = b.caps ? 'SAVE' : 'Save';
  s.style.cssText = `font-size:${px}px;font-weight:${b.weight};color:${hex(text)};background:${hex(back)};border-radius:${b.round / b.size * px}px;padding:${px * .5}px ${px * 1.05}px;border-color:${b.edge ?? hex(back)}`;
  return s;
}
const node = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };

/* Which one's too faint? */
let round = 0, right = 0;
function deal() {
  const pair = $('#pair'), [bad, good, flip] = ROUNDS[round]; pair.replaceChildren(); $('#next').hidden = true; $('#say').textContent = round ? 'And these?' : 'Pick one.';
  for (const i of flip ? [good, bad] : [bad, good]) {
    const b = document.createElement('button'), n = node('span', '', 'note'); b.className = 'pick'; b.append(draw(B[i], innerWidth < 760 ? 26 : 44), n); pair.append(b);
    b.onclick = () => {
      const hit = i === bad; right += hit;
      [...pair.children].forEach((c, k) => { const j = (flip ? [good, bad] : [bad, good])[k]; c.disabled = true; c.classList.add(j === bad ? 'bad' : 'good'); c.querySelector('.note').textContent = `${j === bad ? 'Too faint' : 'Readable'}: ${two(B[j].ratio)}. From ${B[j].kit}.`; });
      round++; const done = round === ROUNDS.length;
      $('#say').textContent = (hit ? 'Yes. ' : 'It’s the other one. ') + (done ? `You got ${right} of ${ROUNDS.length}.` : 'It needs 4.5.');
      $('#next').textContent = done ? 'Go again' : 'Next pair'; $('#next').hidden = false; $('#next').focus({ preventScroll: true });
      if (done) { round = 0; right = 0; }
    };
  }
}
$('#next').onclick = () => { deal(); $('#pair button').focus({ preventScroll: true }); };
deal();

/* The chart */
const sorted = B.map((_, i) => i).sort((a, b) => B[b].ratio - B[a].ratio);
{
  // Like the real thing: each line is smaller than the last and as full as it can be.
  let px = innerWidth < 760 ? 30 : 46, k = 0; const small = innerWidth < 760 ? 11 : 12;
  while (k < sorted.length) {
    const line = node('div', undefined, 'line'), room = $('#chart').clientWidth; line.style.fontSize = `${px}px`; $('#chart').append(line);
    for (let used = 0; k < sorted.length; k++) { const i = sorted[k], b = document.createElement('button'); b.dataset.i = i; b.setAttribute('aria-label', `${B[i].kit}, ${B[i].kind}, contrast ${two(B[i].ratio)}`); b.append(draw(B[i], px)); line.append(b); used += b.getBoundingClientRect().width + px * .55; if (used > room && line.children.length > 1) { b.remove(); break; } }
    px = Math.max(small, px * .82);
  }
}
let eye = 0;
$('#eyes').innerHTML = EYES.map((e, i) => `<button class="ui" data-i="${i}">${e.name}</button>`).join('');
function look() {
  const { need } = EYES[eye], lost = B.filter((b) => b.ratio < need).length;
  document.querySelectorAll('#eyes button').forEach((b, i) => b.setAttribute('aria-pressed', i === eye));
  document.querySelectorAll('.line button').forEach((b) => b.classList.toggle('lost', B[b.dataset.i].ratio < need));
  $('#count').textContent = `${lost} of ${B.length} are too faint. These eyes need ${need}.`;
}
$('#eyes').onclick = (e) => { if (e.target.dataset.i) { eye = +e.target.dataset.i; look(); } };
look();
$('#chart').onclick = (e) => {
  const at = e.target.closest('[data-i]'); if (!at) return; document.querySelector('.line .on')?.classList.remove('on'); at.classList.add('on');
  const b = B[at.dataset.i], ok = b.ratio >= 4.5, part = (label, el, r) => { const d = node('div'); d.append(node('span', label), el, node('span', two(r))); return d; };
  const first = node('div'); first.append(node('b', b.kit), node('span', `“${b.kind}” button. ${ok ? 'Fine for most people.' : 'Needs 4.5.'}`));
  const out = [first, part('As it is', draw(b, 22), b.ratio)];
  if (!ok) { const dark = fix(b.back, b.text), black = [0, 0, 0]; out.push(part('Black writing', draw(b, 22, { text: black }), ratio(black, b.back)), part(`Darker, ${hex(dark)}`, draw(b, 22, { back: dark }), ratio(b.text, dark))); }
  $('#about').replaceChildren(...out);
};

/* White writing */
const faint = sorted.filter((i) => B[i].ratio < 4.5).reverse();
let black = false;
function wall() { $('#wall').replaceChildren(...faint.map((i) => draw(B[i], innerWidth < 760 ? 15 : 24, black ? { text: [0, 0, 0] } : {}))); $('#swap').setAttribute('aria-pressed', black); $('#swap').textContent = black ? 'Put it back' : 'Turn the writing black'; }
$('#swap').onclick = () => { black = !black; wall(); };
wall();

/* Your own two */
function mine() {
  const a = colour($('#t1').value), b = colour($('#t2').value), see = $('#see');
  if (!a || !b) { $('#score').textContent = '?'; $('#means').textContent = 'I can’t read that colour. Try something like #f5821f or rgb(245, 130, 31).'; see.replaceChildren(); return; }
  $('#c1').value = hex(a); $('#c2').value = hex(b);
  const r = ratio(a, b), chip = (t, k) => { const s = node('span', 'Read me', 'kit'); s.style.cssText = `color:${hex(t)};background:${hex(k)};font-weight:600`; return s; };
  $('#score').textContent = two(r); $('#means').textContent = r >= 7 ? 'Good for nearly everyone.' : r >= 4.5 ? 'Good for most people.' : r >= 3 ? 'Only for big writing, or sharp eyes.' : 'Too faint, even for good eyes.';
  see.replaceChildren(chip(a, b));
  if (r >= 4.5) return void see.append(node('p', 'Nothing to fix.'));
  const tips = node('div', undefined, 'tips'), offer = (which, c, t, k, words) => { if (!c) return; const u = node('button', undefined, 'ui'), i = node('i', 'Aa'); i.style.cssText = `color:${hex(t)};background:${hex(k)}`; u.append(i, node('span', `${words} ${hex(c)}`)); u.onclick = () => { $(which).value = hex(c); mine(); }; tips.append(u); };
  const back = fix(b, a), text = fix(a, b); offer('#t2', back, a, back ?? b, 'Change what’s behind to'); offer('#t1', text, text ?? a, b, 'Change the writing to');
  see.append(node('p', 'The smallest changes that work:'), tips);
}
for (const [c, t] of [['#c1', '#t1'], ['#c2', '#t2']]) { $(c).oninput = () => { $(t).value = $(c).value; mine(); }; $(t).oninput = mine; }
mine();

/* A whole stylesheet */
let found = [];
function test() {
  found = rules($('#css').value); const bad = found.filter((r) => r.ratio < 4.5);
  $('#told').textContent = found.length ? `${bad.length} of ${found.length} are too faint.` : 'No rule there sets both a writing colour and a background.';
  $('#save').hidden = $('#list').hidden = !found.length;
  $('#list tbody').replaceChildren(...found.slice(0, 60).map((r) => { const tr = node('tr'), chip = node('span', 'Read me', 'kit'), cell = (el) => { const d = node('td'); d.append(el); return d; }; chip.style.cssText = `color:${hex(r.text)};background:${hex(r.back)};padding:.4em .9em;border-radius:4px;border:1px solid #cdd3d1`; const ok = r.ratio >= 4.5, t = fix(r.text, r.back), b = fix(r.back, r.text), n = node('td', two(r.ratio), ok ? 'n' : 'n no'); tr.append(node('td', r.where), cell(chip), n, node('td', ok ? '' : t ? hex(t) : 'None'), node('td', ok ? '' : b ? hex(b) : 'None')); return tr; }));
}
$('#check').onclick = test;
$('#open').onclick = () => $('#file').click();
$('#file').onchange = async (e) => { const f = e.target.files[0]; if (f) { $('#css').value = await f.text(); test(); } };
$('#save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(found)], { type: 'text/csv' })); a.download = 'contrast.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

/* Kit by kit */
$('#kits').innerHTML = VERSIONS.map(([kit, version]) => { const mine_ = B.filter((b) => b.kit === kit).sort((a, b) => b.ratio - a.ratio), bad = mine_.filter((b) => b.ratio < 4.5).length; return { kit, version, bad, n: mine_.length, pips: mine_.map((b) => `<i${b.ratio < 4.5 ? ' class="x"' : ''}></i>`).join('') }; }).sort((a, b) => b.bad / b.n - a.bad / a.n || a.kit.localeCompare(b.kit)).map((k) => `<tr><td class="n">${k.kit}</td><td>${k.version}</td><td><div class="pips">${k.pips}</div></td><td>${k.bad ? `${k.bad} of ${k.n}` : 'None'}</td></tr>`).join('');
