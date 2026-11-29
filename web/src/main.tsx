import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

type ColorValue =
  | string
  | { colorSpace: string; components: number[]; alpha?: number };
type Token = { value: ColorValue; description?: string };
type Pair = {
  id: string;
  label: string;
  foreground: string;
  background: string;
  canvas: ColorValue;
  kind: "text" | "boundary";
  font_size: number;
  font_weight: number;
  level: "AA" | "AAA";
  inactive: boolean;
  sample: string;
};
type Manual = {
  status: "not_assessed" | "observed_pass" | "observed_issue";
  note: string;
};
type Study = {
  schema: number;
  name: string;
  tokens: Record<string, Token>;
  pairs: Pair[];
  manual: Record<string, Manual>;
};
type Finding = {
  id: string;
  ratio: number;
  minimum: number;
  criterion: string;
  large_text: boolean;
  outcome: "meets_ratio" | "below_ratio" | "not_applicable";
  effective_foreground: number[];
  effective_background: number[];
  foreground_chain: string[];
  background_chain: string[];
};
type Report = {
  engine: string;
  input_sha256: string;
  scope: string;
  tokens: Record<string, { rgba: number[]; chain: string[] }>;
  pairs: Finding[];
  matrix: { tokens: string[]; canvas: string; ratios: number[][] };
  published_tokens_unchanged: string[];
  counts: Record<string, number>;
  manual: Record<string, Manual>;
};
type Revision = {
  workspace: string;
  revision: number;
  created_at: string;
  note: string;
  document: Study;
  report: Report;
  report_sha256: string;
  replayed?: boolean;
};
type History = Pick<
  Revision,
  "revision" | "created_at" | "note" | "report_sha256"
> & { input_sha256: string };
type Save = {
  workspace: string;
  expected_revision: number;
  key: string;
  note: string;
  document: Study;
};

const names: Record<string, string> = {
  keyboard: "Keyboard operation",
  focus: "Focus visibility and order",
  names: "Accessible names and semantics",
  reflow: "Reflow and text enlargement",
  "color-cues": "Information beyond color",
};
const outcomes = {
  meets_ratio: "Meets ratio",
  below_ratio: "Below ratio",
  not_applicable: "Declared inactive",
};
const rgba = (v: number[]) =>
  `rgb(${v
    .slice(0, 3)
    .map((x) => x * 255)
    .join(" ")} / ${v[3] ?? 1})`;
const colorText = (v: ColorValue): string =>
  typeof v === "string" ? v : JSON.stringify(v);
const parseColorInput = (v: string): ColorValue => {
  if (/^\{\s*"/.test(v.trim())) {
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }
  return v;
};
const clone = <T,>(v: T): T => structuredClone(v);
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Request failed";

async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
      : AbortSignal.timeout(10000),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function Select({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
  disabled?: boolean;
}) {
  const id = React.useId();
  return (
    <label className="field" htmlFor={id}>
      <span id={`${id}-label`}>{label}</span>
      <select
        id={id}
        aria-labelledby={`${id}-label`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function App() {
  const [saved, setSaved] = useState<Revision | null>(null);
  const [doc, setDoc] = useState<Study | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [comparison, setComparison] = useState<Revision | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [selected, setSelected] = useState("body-dark");
  const [view, setView] = useState("Specimen");
  const [tokenName, setTokenName] = useState("color.white");
  const [tokenInput, setTokenInput] = useState("");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("Loading saved review…");
  const [error, setError] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const busy = saving || loading;
  const pending = useRef<Save | null>(null);
  const epoch = useRef(0);
  const comparisonEpoch = useRef(0);
  const upload = useRef<HTMLInputElement>(null);
  const sourceDialog = useRef<HTMLDialogElement>(null);

  async function reload() {
    ++comparisonEpoch.current;
    setLoading(true);
    setError("");
    try {
      const [current, revisions] = await Promise.all([
        api<Revision>("/api/current"),
        api<History[]>("/api/history"),
      ]);
      pending.current = null;
      setSaved(current);
      setDoc(clone(current.document));
      setReport(current.report);
      setComparison(current);
      setHistory(revisions);
      setSelected(current.document.pairs[0].id);
      setTokenName(Object.keys(current.document.tokens)[0]);
      setNote("");
      setMessage(`Saved revision ${current.revision} loaded.`);
    } catch (e) {
      setError(errorText(e));
      setMessage("Review could not load. Retry loading the saved revision.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void reload();
  }, []);
  useEffect(() => {
    if (!doc) return;
    const id = ++epoch.current;
    const controller = new AbortController();
    setAnalyzing(true);
    setError("");
    const timer = setTimeout(() => {
      void api<Report>("/api/analyze", doc, controller.signal)
        .then((result) => {
          if (id === epoch.current) {
            setReport(result);
            setAnalyzing(false);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted && id === epoch.current) {
            setError(errorText(e));
            setReport(null);
            setAnalyzing(false);
          }
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [doc]);
  useEffect(() => {
    const token =
      doc && Object.hasOwn(doc.tokens, tokenName)
        ? doc.tokens[tokenName]
        : undefined;
    if (token)
      setTokenInput(
        typeof token.value === "string"
          ? token.value
          : JSON.stringify(token.value),
      );
  }, [tokenName, doc?.tokens]);

  const dirty =
    !!doc && !!saved && JSON.stringify(doc) !== JSON.stringify(saved.document);
  const pair = doc?.pairs.find((p) => p.id === selected) ?? doc?.pairs[0];
  const finding = report?.pairs.find((p) => p.id === pair?.id);
  const previous = comparison?.report.pairs.find((p) => p.id === pair?.id);
  const allTokens = useMemo(
    () => Object.keys(doc?.tokens ?? {}).sort(),
    [doc?.tokens],
  );
  const impacts =
    report?.pairs.filter((p) => {
      const old = comparison?.report.pairs.find((v) => v.id === p.id);
      return (
        !old ||
        old.ratio !== p.ratio ||
        old.outcome !== p.outcome ||
        old.minimum !== p.minimum ||
        JSON.stringify(doc?.pairs.find((v) => v.id === p.id)) !==
          JSON.stringify(
            comparison?.document.pairs.find((v) => v.id === p.id),
          ) ||
        [...p.foreground_chain, ...p.background_chain].some(
          (name) =>
            JSON.stringify(doc?.tokens[name]?.value) !==
            JSON.stringify(comparison?.document.tokens[name]?.value),
        )
      );
    }) ?? [];

  function update(mutator: (draft: Study) => void) {
    if (!doc || busy) return;
    const next = clone(doc);
    mutator(next);
    setReport(null);
    setAnalyzing(true);
    setDoc(next);
    setMessage(
      "Unsaved draft. Analysis updates from the declared token values.",
    );
  }
  function updatePair(value: Partial<Pair>) {
    update((next) => {
      const p = next.pairs.find((p) => p.id === pair?.id);
      if (p) Object.assign(p, value);
    });
  }
  function editToken() {
    try {
      const value = tokenInput.trim().startsWith('{"')
        ? JSON.parse(tokenInput)
        : tokenInput.trim();
      update((next) => {
        next.tokens[tokenName].value = value;
      });
    } catch {
      setError(
        "Enter a hex color, {token.alias}, or the supported sRGB JSON object.",
      );
    }
  }
  async function save() {
    if (!doc || !saved || !report || analyzing || !note.trim()) return;
    setSaving(true);
    setError("");
    const candidate: Save = {
      workspace: saved.workspace,
      expected_revision: saved.revision,
      key: crypto.randomUUID(),
      note: note.trim(),
      document: clone(doc),
    };
    if (
      !pending.current ||
      JSON.stringify(pending.current.document) !== JSON.stringify(doc) ||
      pending.current.note !== candidate.note
    )
      pending.current = candidate;
    try {
      const result = await api<Revision>("/api/save", pending.current);
      setSaved(result);
      setDoc(clone(result.document));
      setReport(result.report);
      setHistory(await api<History[]>("/api/history"));
      pending.current = null;
      setNote("");
      setMessage(
        `Revision ${result.revision} ${result.replayed ? "recovered from the identical save receipt" : "saved"}.`,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  async function importFile(file: File | undefined) {
    if (!file || busy) return;
    setLoading(true);
    setError("");
    try {
      if (file.size > 400000)
        throw new Error(
          "Import is limited to 400 KB before JSON transport escaping.",
        );
      const source_text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      const result = await api<{ document: Study; report: Report }>(
        "/api/import",
        { format: "auto", source_text },
      );
      setDoc(result.document);
      setReport(result.report);
      setSelected(result.document.pairs[0].id);
      setTokenName(Object.keys(result.document.tokens)[0]);
      setMessage(
        "Imported as an unsaved draft. Manual checks were not inferred.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      if (upload.current) upload.current.value = "";
      setLoading(false);
    }
  }
  function exportDraft() {
    if (!doc || !report || analyzing) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "palette-proof-study.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  async function compare(revision: string) {
    const request = ++comparisonEpoch.current;
    try {
      const result = await api<Revision>(`/api/revisions/${revision}`);
      if (request === comparisonEpoch.current) setComparison(result);
    } catch (e) {
      if (request === comparisonEpoch.current) setError(errorText(e));
    }
  }

  return (
    <>
      <a className="skip" href="#review-content">
        Skip to review
      </a>
      <header className="masthead">
        <a href="/" className="wordmark">
          Palette<span>Proof</span>
        </a>
        <span className="project-label">COLOR TOKEN REVIEW</span>
        <div className="header-actions">
          <button onClick={() => sourceDialog.current?.showModal()}>
            Source & scope
          </button>
          <a href="/graph/">Graph tool</a>
          <button
            disabled={!doc || busy}
            onClick={() => upload.current?.click()}
          >
            Import JSON
          </button>
          <input
            ref={upload}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void importFile(e.target.files?.[0])}
          />
        </div>
      </header>
      <div className="status-line">
        <p role="status">
          {analyzing ? "Analyzing the current draft…" : message}
        </p>
        <button disabled={busy} onClick={() => void reload()}>
          Reload saved
        </button>
      </div>
      {error && (
        <div className="error" role="alert">
          <strong>Review needs attention</strong>
          <span>{error}</span>
        </div>
      )}
      {!doc || !saved ? (
        <main className="loading">
          <h1>Token review</h1>
          <p>{message}</p>
        </main>
      ) : (
        <>
          <section className="study-heading">
            <div>
              <p className="eyebrow">
                {report?.published_tokens_unchanged.length
                  ? `GC PUBLISHED MATCHES · ${report.published_tokens_unchanged.length} TOKENS`
                  : "LOCAL COLOR STUDY"}
              </p>
              <h1>
                Color
                <br />
                <em>combinations.</em>
              </h1>
            </div>
            <div className="study-meta">
              <strong>
                {doc.pairs.length}
                <span>declared contexts</span>
              </strong>
              <p>
                {Object.keys(doc.tokens).length} tokens · revision{" "}
                {saved.revision}
                <br />
                {dirty ? "Unsaved changes" : "Saved study"}
              </p>
            </div>
          </section>
          <nav className="view-tabs" aria-label="Review workspace">
            {[
              "Specimen",
              "Token matrix",
              "Manual review",
              "Revision history",
            ].map((name) => (
              <button
                key={name}
                aria-pressed={view === name}
                onClick={() => setView(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <main
            id="review-content"
            className={
              "workbench view-" + view.replaceAll(" ", "-").toLowerCase()
            }
            tabIndex={-1}
          >
            <aside className="contexts" aria-label="Declared usage contexts">
              <div className="rail-title">
                <h2>Contexts</h2>
                <span>{doc.pairs.length}</span>
              </div>
              {doc.pairs.map((p) => {
                const f = report?.pairs.find((f) => f.id === p.id);
                return (
                  <button
                    className={
                      "context " + (p.id === pair?.id ? "selected" : "")
                    }
                    key={p.id}
                    onClick={() => {
                      setSelected(p.id);
                      setView("Specimen");
                    }}
                    aria-pressed={p.id === pair?.id}
                  >
                    <span className="context-colors" aria-hidden="true">
                      <i
                        style={{
                          background: report?.tokens[p.background]
                            ? rgba(report.tokens[p.background].rgba)
                            : "#333",
                        }}
                      />
                      <i
                        style={{
                          background: report?.tokens[p.foreground]
                            ? rgba(report.tokens[p.foreground].rgba)
                            : "#777",
                        }}
                      />
                    </span>
                    <span>
                      <strong>{p.label}</strong>
                      <small>
                        {p.kind === "text"
                          ? `${p.font_size} px / ${p.font_weight}`
                          : "Essential boundary"}{" "}
                        · {p.level}
                      </small>
                    </span>
                    <span className={"context-ratio " + (f?.outcome ?? "")}>
                      {f ? f.ratio.toFixed(2) : "—"}
                      <small>
                        {f?.outcome === "below_ratio"
                          ? "Below"
                          : f?.outcome === "not_applicable"
                            ? "Inactive"
                            : f
                              ? "Meets"
                              : ""}
                      </small>
                    </span>
                  </button>
                );
              })}
            </aside>
            <section className="review-pane" aria-busy={analyzing}>
              {view === "Specimen" && pair && (
                <>
                  <div className="pane-title">
                    <div>
                      <p className="eyebrow">
                        DECLARED {pair.kind === "text" ? "TEXT" : "BOUNDARY"}{" "}
                        CONTEXT
                      </p>
                      <h2>{pair.label}</h2>
                    </div>
                    <span className="criterion">
                      SC {finding?.criterion ?? "—"}
                    </span>
                  </div>
                  {finding ? (
                    <>
                      <div
                        className="specimen"
                        data-contrast-specimen="true"
                        style={{
                          background: rgba(finding.effective_background),
                          color: rgba(finding.effective_foreground),
                        }}
                      >
                        <div className="specimen-mark" aria-hidden="true">
                          Aa<span>09</span>
                        </div>
                        <p
                          className="specimen-copy"
                          style={{
                            fontSize: pair.font_size,
                            fontWeight: pair.font_weight,
                          }}
                        >
                          {pair.sample}
                        </p>
                        {pair.kind === "boundary" ? (
                          <label className="boundary-demo">
                            Account reference
                            <input
                              aria-label="Boundary specimen account reference"
                              placeholder="Example input"
                              style={{
                                borderColor: rgba(finding.effective_foreground),
                              }}
                            />
                          </label>
                        ) : (
                          <button
                            className="specimen-button"
                            disabled={pair.inactive}
                            style={{
                              color: "inherit",
                              borderColor: "currentColor",
                            }}
                            onClick={() =>
                              setMessage(
                                "Specimen button activated. Record keyboard/focus observations under Manual review.",
                              )
                            }
                          >
                            Continue
                          </button>
                        )}
                        <span className="specimen-caption">
                          Declared colors · not a screenshot audit
                        </span>
                      </div>
                      <div className={"ratio-strip " + finding.outcome}>
                        <div className="ratio">
                          <strong>{finding.ratio.toFixed(2)}</strong>
                          <span>: 1</span>
                        </div>
                        <div>
                          <strong>{outcomes[finding.outcome]}</strong>
                          <p>
                            {finding.outcome === "not_applicable"
                              ? "Exemption is a user declaration; verify that this control is actually inactive."
                              : `${finding.minimum}:1 target · ${pair.kind === "boundary" ? "declared essential boundary" : finding.large_text ? "large text" : "normal text"}`}
                          </p>
                        </div>
                      </div>
                      <details className="calculation">
                        <summary>Calculation and dependency trace</summary>
                        <dl>
                          <div>
                            <dt>Unrounded ratio</dt>
                            <dd>{finding.ratio.toPrecision(16)}</dd>
                          </div>
                          <div>
                            <dt>Foreground chain</dt>
                            <dd>{finding.foreground_chain.join(" / ")}</dd>
                          </div>
                          <div>
                            <dt>Background chain</dt>
                            <dd>{finding.background_chain.join(" / ")}</dd>
                          </div>
                          <div>
                            <dt>Canvas</dt>
                            <dd>{colorText(pair.canvas)}</dd>
                          </div>
                          <div>
                            <dt>Compared revision</dt>
                            <dd>
                              {comparison?.revision} ·{" "}
                              {previous
                                ? previous.ratio.toFixed(4) + ":1"
                                : "new context"}
                            </dd>
                          </div>
                        </dl>
                        <p>
                          Source-over compositing uses encoded sRGB channels.
                          Luminance is then calculated from linearized channels.
                          Decisions use the full ratio; display rounding never
                          changes the result.
                        </p>
                      </details>
                    </>
                  ) : (
                    <div className="invalid-specimen">
                      {analyzing
                        ? "Analyzing the current draft…"
                        : "Correct the draft to calculate a specimen. No previous result is presented as current."}
                    </div>
                  )}
                  <div className="scope-line">
                    Contrast is one part of accessibility. Keyboard use, focus,
                    names, reflow and non-color cues require separate review.
                  </div>
                </>
              )}
              {view === "Token matrix" && (
                <>
                  <div className="pane-title">
                    <div>
                      <p className="eyebrow">
                        PUBLISHED VALUES + DRAFT CHANGES
                      </p>
                      <h2>Token relationships</h2>
                    </div>
                  </div>
                  <p className="view-note">
                    Select a token to edit its value. Aliases retain their
                    dependency chain. A matching published value is not an
                    approval of every usage.
                  </p>
                  {report && (
                    <div className="matrix-wrap">
                      <table className="matrix">
                        <caption>
                          Foreground rows / background columns · ratios on
                          canvas {report.matrix.canvas}. No usage-role verdict
                          inferred.
                        </caption>
                        <thead>
                          <tr>
                            <th>Foreground</th>
                            {report.matrix.tokens.map((name) => (
                              <th key={name}>{name}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {report.matrix.tokens.map((name, i) => (
                            <tr key={name}>
                              <th>{name}</th>
                              {report.matrix.tokens.map((bg, j) => (
                                <td
                                  key={bg}
                                  className={i === j ? "matrix-same" : ""}
                                >
                                  {report.matrix.ratios[i][j].toFixed(2)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <label className="search-label">
                    Find a token
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="text, blue, focus…"
                    />
                  </label>
                  <div className="token-table-wrap">
                    <table className="token-table">
                      <caption>
                        Resolved color tokens and exact source matching
                      </caption>
                      <thead>
                        <tr>
                          <th>Token</th>
                          <th>Value or alias</th>
                          <th>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allTokens
                          .filter((name) =>
                            name.toLowerCase().includes(query.toLowerCase()),
                          )
                          .map((name) => (
                            <tr
                              key={name}
                              className={name === tokenName ? "chosen" : ""}
                            >
                              <th>
                                <button onClick={() => setTokenName(name)}>
                                  <i
                                    style={{
                                      background: report?.tokens[name]
                                        ? rgba(report.tokens[name].rgba)
                                        : "#444",
                                    }}
                                  />
                                  {name}
                                </button>
                              </th>
                              <td>
                                {typeof doc.tokens[name].value === "string"
                                  ? String(doc.tokens[name].value)
                                  : "sRGB object"}
                              </td>
                              <td>
                                {report?.published_tokens_unchanged.includes(
                                  name,
                                )
                                  ? "Published match"
                                  : "Authored / changed"}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {view === "Manual review" && (
                <>
                  <div className="pane-title">
                    <div>
                      <p className="eyebrow">
                        OBSERVATIONS, NOT AUTOMATIC VERDICTS
                      </p>
                      <h2>Beyond the ratio</h2>
                    </div>
                  </div>
                  <p className="view-note">
                    Record what you actually checked, including browser,
                    viewport and interaction. These five categories are prompts,
                    not an exhaustive WCAG checklist.
                  </p>
                  <fieldset disabled={busy} className="manual-checks">
                    {Object.entries(doc.manual).map(([id, item]) => (
                      <section key={id}>
                        <h3>{names[id]}</h3>
                        <Select
                          label={`${names[id]} outcome`}
                          value={item.status}
                          options={[
                            "not_assessed",
                            "observed_pass",
                            "observed_issue",
                          ].map((v) => [v, v.replaceAll("_", " ")])}
                          onChange={(status) =>
                            update((next) => {
                              next.manual[id].status =
                                status as Manual["status"];
                            })
                          }
                        />
                        <label className="field">
                          <span>Observation and conditions</span>
                          <textarea
                            value={item.note}
                            maxLength={1200}
                            placeholder="Describe the actual test and observed result."
                            onChange={(e) =>
                              update((next) => {
                                next.manual[id].note = e.target.value;
                              })
                            }
                          />
                        </label>
                      </section>
                    ))}
                  </fieldset>
                </>
              )}
              {view === "Revision history" && (
                <>
                  <div className="pane-title">
                    <div>
                      <p className="eyebrow">APPEND-ONLY LOCAL RECORDS</p>
                      <h2>Saved decisions</h2>
                    </div>
                  </div>
                  <p className="view-note">
                    Each saved report is bound to its exact input. Comparing a
                    revision does not replace your draft.
                  </p>
                  <ol className="history">
                    {history.map((item) => (
                      <li key={item.revision}>
                        <div>
                          <strong>Revision {item.revision}</strong>
                          <time>
                            {new Date(item.created_at).toLocaleString()}
                          </time>
                        </div>
                        <p>{item.note}</p>
                        <code>{item.input_sha256}</code>
                        <div className="history-actions">
                          <button
                            onClick={() => void compare(String(item.revision))}
                          >
                            Compare this revision
                          </button>
                          <a
                            href={`/api/revisions/${item.revision}/export`}
                            download
                          >
                            Download saved report
                          </a>
                        </div>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </section>
            <aside className="inspector" aria-label="Review controls">
              <fieldset disabled={busy}>
                {view === "Specimen" && pair ? (
                  <>
                    <h2>Usage settings</h2>
                    <Select
                      label="Foreground token"
                      value={pair.foreground}
                      options={allTokens.map((n) => [n, n])}
                      onChange={(foreground) => updatePair({ foreground })}
                    />
                    <Select
                      label="Background token"
                      value={pair.background}
                      options={allTokens.map((n) => [n, n])}
                      onChange={(background) => updatePair({ background })}
                    />
                    <div className="two-fields">
                      <Select
                        label="Declared role"
                        value={pair.kind}
                        options={[
                          ["text", "Text"],
                          ["boundary", "Boundary"],
                        ]}
                        onChange={(kind) =>
                          updatePair({ kind: kind as Pair["kind"] })
                        }
                      />
                      <Select
                        label="Text target"
                        value={pair.level}
                        options={[
                          ["AA", "AA ratio"],
                          ["AAA", "AAA ratio"],
                        ]}
                        onChange={(level) =>
                          updatePair({ level: level as Pair["level"] })
                        }
                      />
                    </div>
                    <div className="two-fields">
                      <label className="field">
                        <span>Size · CSS px</span>
                        <input
                          type="number"
                          min={1}
                          max={200}
                          step="any"
                          value={pair.font_size}
                          onChange={(e) =>
                            updatePair({ font_size: Number(e.target.value) })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>Weight</span>
                        <input
                          type="number"
                          min={100}
                          max={900}
                          step={100}
                          value={pair.font_weight}
                          onChange={(e) =>
                            updatePair({ font_weight: Number(e.target.value) })
                          }
                        />
                      </label>
                    </div>
                    <label className="field">
                      <span>Opaque canvas</span>
                      <input
                        value={colorText(pair.canvas)}
                        onChange={(e) =>
                          updatePair({
                            canvas: parseColorInput(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={pair.inactive}
                        onChange={(e) =>
                          updatePair({ inactive: e.target.checked })
                        }
                      />
                      Declared inactive control
                    </label>
                  </>
                ) : (
                  <>
                    <h2>Edit a token</h2>
                    <Select
                      label="Token"
                      value={
                        Object.hasOwn(doc.tokens, tokenName)
                          ? tokenName
                          : allTokens[0]
                      }
                      options={allTokens.map((n) => [n, n])}
                      onChange={setTokenName}
                    />
                    <label className="field">
                      <span>Value or alias</span>
                      <input
                        value={tokenInput}
                        onChange={(e) => setTokenInput(e.target.value)}
                        spellCheck={false}
                      />
                    </label>
                    <button
                      className="apply"
                      onClick={editToken}
                      disabled={!Object.hasOwn(doc.tokens, tokenName)}
                    >
                      Apply to draft
                    </button>
                    <p className="field-note">
                      Hex, {"{token.path}"}, or an sRGB color object. Alpha is
                      composited over the declared canvas.
                    </p>
                  </>
                )}
                <div className="impact">
                  <Select
                    label="Compare against"
                    value={String(comparison?.revision ?? saved.revision)}
                    options={history.map((r) => [
                      String(r.revision),
                      `Revision ${r.revision}`,
                    ])}
                    onChange={(v) => void compare(v)}
                  />
                  <h3>{impacts.length} changed contexts</h3>
                  <ul>
                    {impacts.slice(0, 6).map((p) => (
                      <li key={p.id}>
                        <span>
                          {doc.pairs.find((v) => v.id === p.id)?.label}
                        </span>
                        <strong>{p.ratio.toFixed(2)}:1</strong>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="save-box">
                  <label className="field">
                    <span>Revision note</span>
                    <textarea
                      value={note}
                      maxLength={500}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="What changed, and why?"
                    />
                  </label>
                  <button
                    className="save"
                    disabled={
                      !dirty || !report || analyzing || !note.trim() || saving
                    }
                    onClick={() => void save()}
                  >
                    {saving ? "Saving revision…" : "Save revision"}
                  </button>
                  <button onClick={exportDraft} disabled={!report || analyzing}>
                    Export study JSON
                  </button>
                  <p className="field-note">
                    Local SQLite history. Unsaved drafts are not retained after
                    reload.
                  </p>
                </div>
              </fieldset>
            </aside>
          </main>
          <footer>
            <span>Uniform sRGB contexts · WCAG 2.2 contrast formulas</span>
            <code>
              {report ? report.input_sha256.slice(0, 20) : "Unvalidated draft"}
            </code>
            <span>Manual assessment remains separate</span>
          </footer>
        </>
      )}
      <dialog ref={sourceDialog} aria-labelledby="source-title">
        <div className="dialog-head">
          <h2 id="source-title">Source & scope</h2>
          <button onClick={() => sourceDialog.current?.close()}>Close</button>
        </div>
        <p>
          The 134 published colors and aliases come from the Canadian Digital
          Service’s GC Design System tokens, version 1.6.0, pinned commit{" "}
          <code>0449b1744d12bf83</code>, under MIT. Two transparency fixtures
          and all 18 usage relationships were authored for this study. They are
          not official GC components or findings about deployed government
          services.
        </p>
        <p>
          Only flat, uniform sRGB colors are supported. No images, gradients,
          blending modes, wide-gamut colors, font rasterization or automatic
          page inspection. The boundary target covers declared essential visual
          information; it does not test focus area, occlusion or complete
          component semantics.
        </p>
        <p>
          Imports support this review schema or a bounded DTCG 2025.10
          color-token subset: nested groups, inherited color type, whole-token
          aliases and numeric sRGB objects. Unsupported constructs fail
          explicitly.
        </p>
        <a
          href="https://design-system.canada.ca/en/styles/colour/"
          target="_blank"
          rel="noreferrer"
        >
          Official GC color guidance
        </a>
        <a
          href="https://www.w3.org/TR/WCAG22/"
          target="_blank"
          rel="noreferrer"
        >
          WCAG 2.2 Recommendation
        </a>
      </dialog>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
