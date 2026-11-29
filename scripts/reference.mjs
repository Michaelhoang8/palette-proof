/* Independent JavaScript arithmetic/source oracle. Does not import Python formulas. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, name), "utf8"));
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const close = (actual, expected, label) => {
  assert.equal(typeof actual, "number", label);
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= 2e-13,
    `${label}: ${actual} vs ${expected}`,
  );
};

export function rgb(value) {
  if (value === "transparent") return [0, 0, 0, 0];
  if (typeof value === "object") return [...value.components, value.alpha ?? 1];
  let hex = value.slice(1);
  if (hex.length < 5) hex = [...hex].map((v) => v + v).join("");
  if (hex.length === 6) hex += "ff";
  return [0, 2, 4, 6].map(
    (i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255,
  );
}

export function ratio(f, b, c) {
  const backdrop = b.slice(0, 3).map((v, i) => c[i] + b[3] * (v - c[i]));
  const ink = f
    .slice(0, 3)
    .map((v, i) => backdrop[i] + f[3] * (v - backdrop[i]));
  const light = (v) =>
    v
      .map((channel) =>
        channel <= 0.04045
          ? channel / 12.92
          : Math.pow((channel + 0.055) / 1.055, 2.4),
      )
      .reduce(
        (sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i],
        0,
      );
  const a = light(ink) + 0.05,
    z = light(backdrop) + 0.05;
  return Math.max(a / z, z / a);
}

function sourceTokens() {
  const tokens = Object.create(null);
  for (const entry of read("sources/gcds/manifest.json").files) {
    const bytes = fs.readFileSync(path.join(ROOT, entry.path));
    assert.equal(hash(bytes), entry.sha256, `source bytes: ${entry.path}`);
    if (!entry.path.endsWith("-color.json")) continue;
    function flatten(node, keys) {
      if (Object.hasOwn(node, "value")) {
        assert.equal(node.type, "color");
        const name = keys.join(".");
        assert.ok(!Object.hasOwn(tokens, name));
        tokens[name] = { value: node.value.replace(/\.value\}$/, "}") };
        if (Object.hasOwn(node, "comment"))
          tokens[name].description = node.comment;
      } else
        for (const [key, value] of Object.entries(node))
          flatten(value, [...keys, key]);
    }
    flatten(JSON.parse(bytes), []);
  }
  return tokens;
}

export function referenceStudy() {
  const doc = read("sources/study.json"),
    published = sourceTokens();
  assert.equal(Object.keys(published).length, 134);
  assert.equal(Object.keys(doc.tokens).length, 136);
  for (const [name, token] of Object.entries(published))
    assert.deepEqual(doc.tokens[name], token);
  const resolve = (name, chain = []) => {
    assert.ok(
      !chain.includes(name) &&
        chain.length < 64 &&
        Object.hasOwn(doc.tokens, name),
    );
    const value = doc.tokens[name].value;
    return typeof value === "string" && value.startsWith("{")
      ? resolve(value.slice(1, -1), [...chain, name])
      : { rgba: rgb(value), chain: [...chain, name] };
  };
  return { doc, published, resolve };
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable(value[key])]),
    );
  return value;
}
function pythonCanonicalHash(value) {
  return hash(
    JSON.stringify(stable(value)).replace(
      /[^\x00-\x7f]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    ),
  );
}

export function verifyReport(report, expected = referenceStudy()) {
  const { doc, published, resolve } = expected;
  assert.equal(report.input_sha256, pythonCanonicalHash(doc));
  assert.deepEqual(
    Object.keys(report.tokens).sort(),
    Object.keys(doc.tokens).sort(),
  );
  assert.deepEqual(
    [...report.published_tokens_unchanged].sort(),
    Object.keys(published).sort(),
  );
  assert.equal(report.pairs.length, doc.pairs.length);
  for (const [name, actual] of Object.entries(report.tokens)) {
    const wanted = resolve(name);
    assert.deepEqual(actual.chain, wanted.chain);
    actual.rgba.forEach((v, i) => close(v, wanted.rgba[i], name));
    assert.equal(actual.rgba.length, 4);
  }
  const counts = { meets_ratio: 0, below_ratio: 0, not_applicable: 0 };
  doc.pairs.forEach((pair, i) => {
    const f = resolve(pair.foreground),
      b = resolve(pair.background);
    const wanted = ratio(f.rgba, b.rgba, rgb(pair.canvas));
    const canvas = rgb(pair.canvas);
    const effectiveBG = b.rgba
      .slice(0, 3)
      .map((v, j) => canvas[j] + b.rgba[3] * (v - canvas[j]));
    const effectiveFG = f.rgba
      .slice(0, 3)
      .map((v, j) => effectiveBG[j] + f.rgba[3] * (v - effectiveBG[j]));
    assert.equal(report.pairs[i].effective_foreground.length, 4);
    assert.equal(report.pairs[i].effective_background.length, 4);
    [...effectiveFG, 1].forEach((v, j) =>
      close(report.pairs[i].effective_foreground[j], v, "effective foreground"),
    );
    [...effectiveBG, 1].forEach((v, j) =>
      close(report.pairs[i].effective_background[j], v, "effective background"),
    );
    const large =
      pair.font_size / (96 / 72) >= 18 ||
      (pair.font_weight >= 700 && pair.font_size / (96 / 72) >= 14);
    const target =
      pair.kind === "boundary"
        ? 3
        : pair.level === "AAA"
          ? large
            ? 4.5
            : 7
          : large
            ? 3
            : 4.5;
    const outcome = pair.inactive
      ? "not_applicable"
      : wanted >= target
        ? "meets_ratio"
        : "below_ratio";
    const actual = report.pairs[i];
    assert.equal(actual.id, pair.id);
    close(actual.ratio, wanted, pair.id);
    assert.equal(actual.minimum, target);
    assert.equal(actual.outcome, outcome);
    assert.deepEqual(actual.foreground_chain, f.chain);
    assert.deepEqual(actual.background_chain, b.chain);
    assert.equal(
      actual.criterion,
      pair.kind === "boundary"
        ? "1.4.11"
        : pair.level === "AAA"
          ? "1.4.6"
          : "1.4.3",
    );
    assert.equal(actual.large_text, pair.kind === "text" && large);
    counts[outcome]++;
  });
  assert.deepEqual(report.counts, counts);
  assert.deepEqual(report.manual, doc.manual);
  const matrixNames = [
    "bg.dark",
    "bg.primary",
    "bg.white",
    "text.primary",
    "text.light",
    "text.secondary",
    "link.default",
    "focus.border",
  ];
  assert.deepEqual(report.matrix.tokens, matrixNames);
  assert.equal(report.matrix.canvas, "#17191f");
  assert.equal(report.matrix.ratios.length, matrixNames.length);
  matrixNames.forEach((f, i) => {
    assert.equal(report.matrix.ratios[i].length, matrixNames.length);
    matrixNames.forEach((b, j) =>
      close(
        report.matrix.ratios[i][j],
        ratio(resolve(f).rgba, resolve(b).rgba, rgb("#17191f")),
        "matrix",
      ),
    );
  });
  assert.equal(report.engine, "palette-proof-srgb-1");
  return counts;
}

function fixtures() {
  let seed = 81927;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const channel = () => [random(), random(), random(), random()];
  const colors = Array.from({ length: 2000 }, () => ({
    foreground: channel(),
    background: channel(),
    canvas: [...channel().slice(0, 3), 1],
  }));
  const thresholds = [];
  for (const size of [16, 18.5, 56 / 3, 23.999, 24, 32])
    for (const weight of [400, 699, 700, 900])
      for (const kind of ["text", "boundary"])
        for (const level of ["AA", "AAA"])
          thresholds.push({
            font_size: size,
            font_weight: weight,
            kind,
            level,
          });
  return { colors, thresholds };
}

export function execute() {
  const fixture = fixtures();
  const run = spawnSync(
    process.env.PYTHON || "python",
    ["scripts/analysis_batch.py"],
    {
      cwd: ROOT,
      input: JSON.stringify(fixture),
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      timeout: 60000,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  const output = JSON.parse(run.stdout);
  verifyReport(output.report);
  assert.equal(output.colors.length, fixture.colors.length);
  let largest = 0;
  fixture.colors.forEach((v, i) => {
    const expected = ratio(v.foreground, v.background, v.canvas);
    close(output.colors[i], expected, `random ${i}`);
    largest = Math.max(largest, Math.abs(output.colors[i] - expected));
  });
  assert.equal(output.thresholds.length, fixture.thresholds.length);
  fixture.thresholds.forEach((p, i) => {
    const large =
      p.font_size >= 24 ||
      (p.font_weight >= 700 && p.font_size >= (14 * 96) / 72);
    const expected =
      p.kind === "boundary"
        ? [3, "1.4.11", false]
        : [
            p.level === "AAA" ? (large ? 4.5 : 7) : large ? 3 : 4.5,
            p.level === "AAA" ? "1.4.6" : "1.4.3",
            large,
          ];
    assert.deepEqual(output.thresholds[i], expected);
  });
  return {
    output,
    summary: {
      passed: true,
      seed: 81927,
      actual_published_tokens: 134,
      authored_tokens: 2,
      declared_usage_pairs: 18,
      matrix_cells: 64,
      randomized_alpha_contexts: 2000,
      threshold_boundaries: fixture.thresholds.length,
      maximum_absolute_ratio_difference: largest,
      fixture_sha256: hash(JSON.stringify(fixture)),
      scope:
        "Independent JS source extraction and scalar arithmetic versus actual Python engine. Controlled random contexts and usage pairs are authored fixtures, not observed page defects.",
    },
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { output, summary } = execute();
  fs.mkdirSync(path.join(ROOT, "evidence"), { recursive: true });
  const files = [
    "proof/analysis.py",
    "proof/contract.py",
    "proof/source.py",
    "scripts/analysis_batch.py",
    "scripts/reference.mjs",
    "sources/study.json",
  ];
  summary.executed_utc = new Date().toISOString();
  summary.source_sha256 = Object.fromEntries(
    files.map((name) => [
      name,
      hash(
        fs
          .readFileSync(path.join(ROOT, name))
          .toString()
          .replaceAll("\r\n", "\n"),
      ),
    ]),
  );
  fs.writeFileSync(
    path.join(ROOT, "evidence/reference.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(ROOT, "evidence/baseline-report.json"),
    JSON.stringify(output.report, null, 2) + "\n",
  );
  console.log(JSON.stringify(summary, null, 2));
}
