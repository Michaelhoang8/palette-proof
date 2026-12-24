const $ = (id) => document.getElementById(id),
  whole = (x) => x.toLocaleString("en-CA"),
  INK = ["#233f94", "#b3282d", "#0f7a63", "#8a3f8f", "#b4610c", "#2a6f9e"],
  RTL = /^(ar|fa|he|ku)/;
const bytes = Uint8Array.from(atob(PACKED), (c) => c.charCodeAt(0)),
  ALL = JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()),
  menus = menusFor(ALL.en),
  found = Object.fromEntries(Object.keys(ALL).filter((l) => l !== "en").map((l) => [l, { ...check(ALL.en, ALL[l], menus), source: ALL.en, target: ALL[l], name: NAMES[l], rtl: RTL.test(l) }]));
let now = "es-ES",
  tab = "faults";

const every = Object.values(found).flatMap((r) => r.faults),
  phrasesDone = Object.values(found).reduce((a, r) => a + r.done, 0);
$("lead").textContent = `One drawing app, ${Object.keys(found).length} languages, ${whole(phrasesDone)} translated phrases. In ${every.filter((f) => f.level === 1).length} places the message arrives broken: a button that can't be pressed, or code where a number should be.`;

for (const [i, [l, r]] of Object.entries(found).entries()) {
  const b = document.createElement("button"),
    part = Math.round((r.done / r.total) * 100);
  b.className = "stamp";
  b.dataset.l = l;
  b.style.setProperty("--c", INK[i % INK.length]);
  b.style.setProperty("--p", `${part}%`);
  b.innerHTML = "<span><b></b><i></i></span>";
  const twin = Object.keys(found).some((x) => x !== l && x.split("-")[0] === l.split("-")[0]);
  b.querySelector("b").textContent = r.name[0].replace(/\s*[(（].*/, "") + (twin ? ` ${l.split("-")[1]}` : "");
  b.querySelector("b").lang = l;
  b.querySelector("i").textContent = `${part}%`;
  b.setAttribute("aria-label", `${r.name[1]}, ${part}% translated, ${r.faults.length} mistakes`);
  if (r.faults.length) {
    const m = document.createElement("strong");
    m.className = "mark";
    m.textContent = r.faults.length;
    b.append(m);
  }
  b.onclick = () => {
    now = l;
    tab = "faults";
    show();
    $("letter").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  $("wall").append(b);
}

/** The phrase with its blanks and tags marked, as text nodes so that nothing in a file can run. */
function put(p, text, hot) {
  const parts = text.split(/(\{\{.*?\}\}|\$\{.*?\}|\{\w+\}|%\(\w+\)[sdif]|%\d+\$[sd]|%[sdif](?!\w)|<\/?[A-Za-z][\w-]*\s*\/?>)/);
  for (const [i, s] of parts.entries()) {
    if (i % 2 && hot) {
      const m = document.createElement("mark");
      m.dir = "ltr";
      m.textContent = s;
      p.append(m);
    } else p.append(s);
  }
}
function row(from, to, r, fault) {
  const d = document.createElement("article");
  d.className = "fault";
  if (fault) {
    d.dataset.l = fault.level;
    const h = document.createElement("h3"),
      b = document.createElement("b"),
      e = document.createElement("em");
    b.textContent = `${fault.kind}. `;
    e.textContent = `${fault.about[0].toUpperCase()}${fault.about.slice(1)}.`;
    h.append(b, e);
    d.append(h);
  }
  const a = document.createElement("p"),
    z = document.createElement("p");
  put(a, from, fault?.level === 1);
  put(z, to, fault?.level === 1);
  z.dir = r.rtl ? "rtl" : "auto";
  d.append(a, z);
  return d;
}
function show() {
  const r = found[now];
  document.querySelectorAll(".stamp").forEach((s) => s.setAttribute("aria-pressed", String(s.dataset.l === now)));
  document.querySelectorAll("[data-t]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.t === tab)));
  $("letter").hidden = false;
  $("who").textContent = r.name[1];
  $("how").textContent = `${whole(r.done)} of ${whole(r.total)} phrases translated. ${r.faults.length ? `${r.faults.length} ${r.faults.length > 1 ? "mistakes" : "mistake"}.` : "No mistakes of the kinds checked."}`;
  const list = $("list");
  list.replaceChildren();
  list.className = tab;
  if (tab === "faults") list.append(...r.faults.map((f) => row(f.from, f.to, r, f)));
  else list.append(...Object.keys(r.source).filter((k) => r.target[k]).map((k) => row(r.source[k], r.target[k], r)));
}
document.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => ((tab = b.dataset.t), show())));

const kinds = {};
for (const f of every) kinds[f.kind] = { n: (kinds[f.kind]?.n ?? 0) + 1, level: f.level };
const MEAN = {
  "Missing link or button": "The tag that makes words clickable is gone or half gone.",
  "Missing blank": "A name or number that should be filled in was dropped.",
  "Wrong blank": "The blank was renamed, so its code shows on screen.",
  "Missing number": "A limit or size was left out.",
  "Two choices, one name": "Two items side by side in a menu read the same.",
  "Missing emphasis": "Bold words or a line break were dropped.",
  "Look-alike letter": "A Latin letter typed inside a Greek or Cyrillic word. It looks right but can't be searched.",
  "Stray space": "A space at the start or end. Sometimes a sentence that was cut off.",
  "Still in English": "Copied over instead of translated.",
};
for (const [k, v] of Object.entries(kinds).sort((a, b) => a[1].level - b[1].level || b[1].n - a[1].n)) {
  const r = $("kinds").insertRow();
  r.insertCell().textContent = v.n;
  const c = r.insertCell(),
    b = document.createElement("strong"),
    e = document.createElement("em");
  b.textContent = `${k}. `;
  e.textContent = MEAN[k] ?? "";
  c.append(b, e);
}

const own = {};
async function take(which, file) {
  if (!file) return;
  try {
    const text = await file.text();
    if (/\.po$/i.test(file.name)) Object.assign(own, readPo(text));
    else own[which] = flat(JSON.parse(text));
  } catch {
    $("ownsay").textContent = `${file.name} could not be read. It needs to be a JSON file of phrases, or a .po file.`;
    return;
  }
  if (!own.source || !own.target) {
    $("ownsay").textContent = `${file.name} is loaded. Now choose the ${own.source ? "translation" : "original"}.`;
    return;
  }
  const r = check(own.source, own.target, menusFor(own.source));
  if (!r.done) {
    $("ownsay").textContent = "The two files have no phrases in common, so there is nothing to compare.";
    return;
  }
  found.own = { ...r, ...own, name: ["", "Your file"], rtl: false };
  now = "own";
  tab = "faults";
  show();
  $("ownsay").textContent = `Checked ${whole(r.done)} phrases and found ${r.faults.length} ${r.faults.length === 1 ? "mistake" : "mistakes"}. They are in the letter above.`;
}
$("f1").onchange = (e) => take("source", e.target.files[0]);
$("f2").onchange = (e) => take("target", e.target.files[0]);
$("save").onclick = () => {
  const r = found[now],
    a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv([["Where", "Problem", "Details", "Original", "Translation"], ...r.faults.map((f) => [f.key, f.kind, f.about, f.from, f.to])])], { type: "text/csv" }));
  a.download = `mistakes-${now}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
show();
