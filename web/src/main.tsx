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
  keyboard: "Works without a mouse",
  focus: "You can see where you are",
  names: "Makes sense read out loud",
  reflow: "Still works zoomed in",
  "color-cues": "Doesn’t rely on colour alone",
};
const outcomes = {
  meets_ratio: "Readable",
  below_ratio: "Too faint",
  not_applicable: "Switched off, so it doesn’t count",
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
  const [view, setView] = useState("Look at it");
  const [tokenName, setTokenName] = useState("color.white");
  const [tokenInput, setTokenInput] = useState("");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("Opening what you saved…");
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
      setMessage(`Opened save number ${current.revision}.`);
    } catch (e) {
      setError(errorText(e));
      setMessage("It couldn’t open. Try again.");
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
      "Not saved yet.",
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
        "Type a colour like #1f497a, or the name of another colour in curly brackets.",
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
        `Saved as number ${result.revision}.`,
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
          "That file is too big. 400 KB is the limit.",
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
        "Opened. It isn’t saved yet.",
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
        Skip to the colours
      </a>
      <header className="masthead">
        <a href="/" className="wordmark">
          Colour check
        </a>
        <div className="header-actions">
          <button onClick={() => sourceDialog.current?.showModal()}>
            About the data
          </button>
          <button
            disabled={!doc || busy}
            onClick={() => upload.current?.click()}
          >
            Open a file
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
          {analyzing ? "Working it out…" : message}
        </p>
        <button disabled={busy} onClick={() => void reload()}>
          Go back to what I saved
        </button>
      </div>
      {error && (
        <div className="error" role="alert">
          <strong>Something’s wrong</strong>
          <span>{error}</span>
        </div>
      )}
      {!doc || !saved ? (
        <main className="loading">
          <h1>Colour check</h1>
          <p>{message}</p>
        </main>
      ) : (
        <>
          <section className="study-heading">
            <div>
              <h1>
                Will people
                <br />
                be able to read it?
              </h1>
            </div>
            <div className="study-meta">
              <strong>
                {doc.pairs.length}
                <span>places it’s used</span>
              </strong>
              <p>
                {Object.keys(doc.tokens).length} colours, save number{" "}
                {saved.revision}
                <br />
                {dirty ? "Not saved yet" : "Saved"}
              </p>
            </div>
          </section>
          <nav className="view-tabs" aria-label="What to look at">
            {[
              "Look at it",
              "The colours",
              "Other checks",
              "What was saved",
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
            <aside className="contexts" aria-label="Places it’s used">
              <div className="rail-title">
                <h2>Where it’s used</h2>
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
                      setView("Look at it");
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
                          ? `Text, ${p.font_size} px`
                          : "An outline"}
                      </small>
                    </span>
                    <span className={"context-ratio " + (f?.outcome ?? "")}>
                      {f ? f.ratio.toFixed(2) : "—"}
                      <small>
                        {f?.outcome === "below_ratio"
                          ? "Too faint"
                          : f?.outcome === "not_applicable"
                            ? "Off"
                            : f
                              ? "OK"
                              : ""}
                      </small>
                    </span>
                  </button>
                );
              })}
            </aside>
            <section className="review-pane" aria-busy={analyzing}>
              {view === "Look at it" && pair && (
                <>
                  <div className="pane-title">
                    <div>
                      <h2>{pair.label}</h2>
                    </div>
                    <span className="criterion">
                      Rule {finding?.criterion ?? "—"}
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
                          Aa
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
                            Your name
                            <input
                              aria-label="Example box"
                              placeholder="Type here"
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
                                "That button works. Try reaching it with the Tab key.",
                              )
                            }
                          >
                            Continue
                          </button>
                        )}
                      </div>
                      <div className={"ratio-strip " + finding.outcome}>
                        <div className="ratio">
                          <strong>{finding.ratio.toFixed(2)}</strong>
                        </div>
                        <div>
                          <strong>{outcomes[finding.outcome]}</strong>
                          <p>
                            {finding.outcome === "not_applicable"
                              ? "Buttons that can’t be pressed are let off. Check that’s true of this one."
                              : `Needs ${finding.minimum}, because it’s ${pair.kind === "boundary" ? "an outline" : finding.large_text ? "big text" : "normal text"}.`}
                          </p>
                        </div>
                      </div>
                      <details className="calculation">
                        <summary>How it’s worked out</summary>
                        <dl>
                          <div>
                            <dt>Exact number</dt>
                            <dd>{finding.ratio.toPrecision(16)}</dd>
                          </div>
                          <div>
                            <dt>Text colour</dt>
                            <dd>{finding.foreground_chain.join(" / ")}</dd>
                          </div>
                          <div>
                            <dt>Background</dt>
                            <dd>{finding.background_chain.join(" / ")}</dd>
                          </div>
                          <div>
                            <dt>Behind that</dt>
                            <dd>{colorText(pair.canvas)}</dd>
                          </div>
                          <div>
                            <dt>Before</dt>
                            <dd>
                              Save number {comparison?.revision}:{" "}
                              {previous
                                ? previous.ratio.toFixed(2)
                                : "not there"}
                            </dd>
                          </div>
                        </dl>
                        <p>
                          See-through colours are laid over what’s behind them first. Then
                          it’s the official contrast sum, from 1 to 21, never rounded
                          before deciding.
                        </p>
                      </details>
                    </>
                  ) : (
                    <div className="invalid-specimen">
                      {analyzing
                        ? "Working it out…"
                        : "Fix the colours and it’ll show here."}
                    </div>
                  )}
                  <div className="scope-line">
                    Colour is one part of it. See Other checks for the rest.
                  </div>
                </>
              )}
              {view === "The colours" && (
                <>
                  <div className="pane-title">
                    <div>
                      <h2>Every colour</h2>
                    </div>
                  </div>
                  <p className="view-note">
                    Pick one to change it. Some colours are set to follow another, so
                    one change can move several.
                  </p>
                  {report && (
                    <div className="matrix-wrap">
                      <table className="matrix">
                        <caption>
                          Text down the side, background along the top, contrast where they
                          meet.
                        </caption>
                        <thead>
                          <tr>
                            <th>Text</th>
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
                    Find a colour
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="blue"
                    />
                  </label>
                  <div className="token-table-wrap">
                    <table className="token-table">
                      <caption>
                        Every colour, and whether it’s still the published one
                      </caption>
                      <thead>
                        <tr>
                          <th>Colour</th>
                          <th>Set to</th>
                          <th>Changed?</th>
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
                                  : "Numbers"}
                              </td>
                              <td>
                                {report?.published_tokens_unchanged.includes(
                                  name,
                                )
                                  ? "No"
                                  : "Yes, or added here"}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {view === "Other checks" && (
                <>
                  <div className="pane-title">
                    <div>
                      <h2>Colour isn’t everything</h2>
                    </div>
                  </div>
                  <p className="view-note">
                    A computer can’t check these. Try each one yourself and write down
                    what happened.
                  </p>
                  <fieldset disabled={busy} className="manual-checks">
                    {Object.entries(doc.manual).map(([id, item]) => (
                      <section key={id}>
                        <h3>{names[id]}</h3>
                        <Select
                          label={`${names[id]}: what happened`}
                          value={item.status}
                          options={[
                            "not_assessed",
                            "observed_pass",
                            "observed_issue",
                          ].map((v) => [
                            v,
                            {
                              not_assessed: "Haven’t tried",
                              observed_pass: "It worked",
                              observed_issue: "It didn’t",
                            }[v]!,
                          ])}
                          onChange={(status) =>
                            update((next) => {
                              next.manual[id].status =
                                status as Manual["status"];
                            })
                          }
                        />
                        <label className="field">
                          <span>What you did and saw</span>
                          <textarea
                            value={item.note}
                            maxLength={1200}
                            placeholder="Tabbed through the form in Chrome"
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
              {view === "What was saved" && (
                <>
                  <div className="pane-title">
                    <div>
                      <h2>What was saved</h2>
                    </div>
                  </div>
                  <p className="view-note">
                    Nothing here is ever changed or thrown away.
                  </p>
                  <ol className="history">
                    {history.map((item) => (
                      <li key={item.revision}>
                        <div>
                          <strong>Save number {item.revision}</strong>
                          <time>
                            {new Date(item.created_at).toLocaleString()}
                          </time>
                        </div>
                        <p>{item.note}</p>
                        <div className="history-actions">
                          <button
                            onClick={() => void compare(String(item.revision))}
                          >
                            Compare with this one
                          </button>
                          <a
                            href={`/api/revisions/${item.revision}/export`}
                            download
                          >
                            Download it
                          </a>
                        </div>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </section>
            <aside className="inspector" aria-label="Settings">
              <fieldset disabled={busy}>
                {view === "Look at it" && pair ? (
                  <>
                    <h2>Change it</h2>
                    <Select
                      label="Text colour"
                      value={pair.foreground}
                      options={allTokens.map((n) => [n, n])}
                      onChange={(foreground) => updatePair({ foreground })}
                    />
                    <Select
                      label="Background"
                      value={pair.background}
                      options={allTokens.map((n) => [n, n])}
                      onChange={(background) => updatePair({ background })}
                    />
                    <div className="two-fields">
                      <Select
                        label="What is it?"
                        value={pair.kind}
                        options={[
                          ["text", "Text"],
                          ["boundary", "An outline"],
                        ]}
                        onChange={(kind) =>
                          updatePair({ kind: kind as Pair["kind"] })
                        }
                      />
                      <Select
                        label="How strict?"
                        value={pair.level}
                        options={[
                          ["AA", "Normal (AA)"],
                          ["AAA", "Strict (AAA)"],
                        ]}
                        onChange={(level) =>
                          updatePair({ level: level as Pair["level"] })
                        }
                      />
                    </div>
                    <div className="two-fields">
                      <label className="field">
                        <span>Size in pixels</span>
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
                        <span>Boldness</span>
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
                      <span>What’s behind the background</span>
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
                      It can’t be pressed
                    </label>
                  </>
                ) : (
                  <>
                    <h2>Change a colour</h2>
                    <Select
                      label="Which one?"
                      value={
                        Object.hasOwn(doc.tokens, tokenName)
                          ? tokenName
                          : allTokens[0]
                      }
                      options={allTokens.map((n) => [n, n])}
                      onChange={setTokenName}
                    />
                    <label className="field">
                      <span>Set it to</span>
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
                      Try it
                    </button>
                    <p className="field-note">
                      A colour like #1f497a, or another colour’s name in curly
                      brackets.
                    </p>
                  </>
                )}
                <div className="impact">
                  <Select
                    label="Compare with"
                    value={String(comparison?.revision ?? saved.revision)}
                    options={history.map((r) => [
                      String(r.revision),
                      `Save number ${r.revision}`,
                    ])}
                    onChange={(v) => void compare(v)}
                  />
                  <h3>{impacts.length} places changed</h3>
                  <ul>
                    {impacts.slice(0, 6).map((p) => (
                      <li key={p.id}>
                        <span>
                          {doc.pairs.find((v) => v.id === p.id)?.label}
                        </span>
                        <strong>{p.ratio.toFixed(2)}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="save-box">
                  <label className="field">
                    <span>Why?</span>
                    <textarea
                      value={note}
                      maxLength={500}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Links were hard to see"
                    />
                  </label>
                  <button
                    className="save"
                    disabled={
                      !dirty || !report || analyzing || !note.trim() || saving
                    }
                    onClick={() => void save()}
                  >
                    {saving ? "Saving…" : "Save"}
                  </button>
                  <button onClick={exportDraft} disabled={!report || analyzing}>
                    Download
                  </button>
                  <p className="field-note">
                    It stays on this computer.
                  </p>
                </div>
              </fieldset>
            </aside>
          </main>
        </>
      )}
      <dialog ref={sourceDialog} aria-labelledby="source-title">
        <div className="dialog-head">
          <h2 id="source-title">About the data</h2>
          <button onClick={() => sourceDialog.current?.close()}>Close</button>
        </div>
        <p>
          The 134 colours are the ones the Government of Canada publishes for
          its websites, version 1.6.0, free to use under the MIT licence. I made
          up the 18 places they’re used and added two see-through colours, so
          nothing here says a government website is hard to read.
        </p>
        <p>
          It only does flat colours. Not photos, fades or fonts. It can open a
          file you downloaded here, or a colour file in the DTCG format that
          design tools export.
        </p>
        <a
          href="https://design-system.canada.ca/en/styles/colour/"
          target="_blank"
          rel="noreferrer"
        >
          The colours, from the people who made them
        </a>
        <a
          href="https://www.w3.org/TR/WCAG22/"
          target="_blank"
          rel="noreferrer"
        >
          The contrast rule (WCAG 2.2)
        </a>
      </dialog>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
