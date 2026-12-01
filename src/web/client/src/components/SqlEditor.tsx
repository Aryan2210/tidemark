import { useEffect, useMemo, useRef, useState } from "react";
import { api, displayCell } from "../api";
import type { QueryResponse, TableInfo } from "../types";
import { rowsToCsv, rowsToJson, uid, type HistoryEntry, type SavedQuery } from "../lib";
import { Dropdown, Modal, downloadFile, relativeTime, store, useToast } from "./ui";
import { Download, Star, Trash } from "./icons";

interface Props {
  tables: TableInfo[];
  saved: SavedQuery[];
  onSavedChange: (saved: SavedQuery[]) => void;
  /** SQL pushed in from outside (e.g. clicking a saved query in the sidebar). */
  incoming: { sql: string; nonce: number } | null;
  onWrite: () => void;
}

const KEYWORDS = [
  "SELECT",
  "FROM",
  "WHERE",
  "INSERT INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE FROM",
  "CREATE TABLE",
  "ORDER BY",
  "GROUP BY",
  "LIMIT",
  "AS OF",
  "DIFF",
  "BETWEEN",
  "AND",
  "HISTORY",
  "BLAME",
  "SNAPSHOT",
  "ROLLBACK",
  "TO",
  "NOW",
];

const EXAMPLES = [
  "SELECT * FROM {table};",
  "SELECT * FROM {table} AS OF '1 hour ago';",
  "DIFF {table} BETWEEN 'v1' AND NOW;",
  "HISTORY {table} WHERE id = 1;",
  "BLAME {table} WHERE id = 1;",
];

const HISTORY_KEY = "tidemark.queryHistory";
const MAX_HISTORY = 50;

export default function SqlEditor({ tables, saved, onSavedChange, incoming, onWrite }: Props) {
  const toast = useToast();
  const [sql, setSql] = useState("");
  const [result, setResult] = useState<QueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [panel, setPanel] = useState<"history" | "saved">("history");
  const [history, setHistory] = useState<HistoryEntry[]>(() => store.get(HISTORY_KEY, []));
  const [saving, setSaving] = useState(false);
  const [saveName, setSaveName] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (incoming) {
      setSql(incoming.sql);
      textareaRef.current?.focus();
    }
  }, [incoming]);

  const suggestions = useMemo(() => {
    const lastWord = /[A-Za-z_][A-Za-z0-9_]*$/.exec(sql)?.[0] ?? "";
    if (lastWord.length === 0) return [];
    const candidates = [...KEYWORDS, ...tables.map((t) => t.name)];
    return candidates
      .filter((c) => c.toLowerCase().startsWith(lastWord.toLowerCase()) && c.toLowerCase() !== lastWord.toLowerCase())
      .slice(0, 8);
  }, [sql, tables]);

  function applySuggestion(word: string) {
    const m = /[A-Za-z_][A-Za-z0-9_]*$/.exec(sql);
    const start = m ? sql.length - m[0].length : sql.length;
    setSql(sql.slice(0, start) + word + " ");
    textareaRef.current?.focus();
  }

  function remember(entry: Omit<HistoryEntry, "id" | "at">) {
    setHistory((h) => {
      const next = [{ ...entry, id: uid(), at: new Date().toISOString() }, ...h.filter((x) => x.sql !== entry.sql)].slice(
        0,
        MAX_HISTORY,
      );
      store.set(HISTORY_KEY, next);
      return next;
    });
  }

  async function run(text = sql) {
    if (text.trim().length === 0) return;
    setRunning(true);
    setError(null);
    const t0 = performance.now();
    try {
      const res = await api.runQuery(text);
      setElapsed(performance.now() - t0);
      setResult(res);
      remember({
        sql: text.trim(),
        ok: true,
        summary: res.kind === "rows" ? `${res.rows.length} row${res.rows.length === 1 ? "" : "s"}` : "ok",
      });
      if (res.kind === "info") onWrite();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setResult(null);
      remember({ sql: text.trim(), ok: false, summary: "error" });
    } finally {
      setRunning(false);
    }
  }

  function saveQuery() {
    const name = saveName.trim();
    if (!name) return;
    onSavedChange([{ id: uid(), name, sql: sql.trim(), at: new Date().toISOString() }, ...saved]);
    setSaving(false);
    setSaveName("");
    setPanel("saved");
    toast("success", `Saved "${name}".`);
  }

  function exportResult(format: "csv" | "json") {
    if (!result || result.kind !== "rows") return;
    const body = format === "csv" ? rowsToCsv(result.columns, result.rows) : rowsToJson(result.columns, result.rows);
    downloadFile(`query-result.${format}`, body, format === "csv" ? "text/csv" : "application/json");
  }

  const firstTable = tables[0]?.name ?? "my_table";

  return (
    <div className="sql-layout">
      <div>
        <div className="editor">
          <div className="editor-head">
            <span className="label">Try</span>
            {EXAMPLES.map((ex) => (
              <button key={ex} className="example-chip" onClick={() => setSql(ex.replace("{table}", firstTable))}>
                {ex.replace("{table}", firstTable)}
              </button>
            ))}
          </div>
          <textarea
            ref={textareaRef}
            className="sql-editor"
            value={sql}
            spellCheck={false}
            placeholder={`SELECT * FROM ${firstTable} AS OF 'yesterday';`}
            onChange={(e) => setSql(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void run();
              }
            }}
          />
          {suggestions.length > 0 && (
            <div className="autocomplete-list">
              {suggestions.map((s) => (
                <span key={s} className="autocomplete-item" onClick={() => applySuggestion(s)}>
                  {s}
                </span>
              ))}
            </div>
          )}
          <div className="editor-foot">
            <button className="btn primary" onClick={() => void run()} disabled={running || sql.trim().length === 0}>
              {running ? "Running…" : "Run"} <span className="kbd">⌘ ⏎</span>
            </button>
            <button className="btn" disabled={sql.trim().length === 0} onClick={() => setSaving(true)}>
              <Star /> Save
            </button>
            <span className="grow" style={{ flex: 1 }} />
            <button className="btn ghost sm" onClick={() => setSql("")} disabled={!sql}>
              Clear
            </button>
          </div>
        </div>

        {error && <div className="error-banner" style={{ marginTop: 14 }}>{error}</div>}

        {result && result.kind === "info" && <div className="info-result">✓ {result.message}</div>}

        {result && result.kind === "rows" && (
          <>
            <div className="result-head">
              <strong>
                {result.rows.length} row{result.rows.length === 1 ? "" : "s"}
              </strong>
              {elapsed !== null && <span>· {elapsed.toFixed(0)} ms</span>}
              <span style={{ flex: 1 }} />
              <Dropdown
                label={
                  <>
                    <Download /> Export results
                  </>
                }
              >
                <button onClick={() => exportResult("csv")}>
                  CSV <span className="hint">.csv</span>
                </button>
                <button onClick={() => exportResult("json")}>
                  JSON <span className="hint">.json</span>
                </button>
              </Dropdown>
            </div>
            <div className="grid-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    {result.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i}>
                      {result.columns.map((c) => {
                        const v = displayCell(row[c]);
                        return (
                          <td key={c} className={v === "" ? "null-value" : ""}>
                            {v || "NULL"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {result.rows.length === 0 && (
                    <tr>
                      <td colSpan={result.columns.length || 1} className="empty-state">
                        (0 rows)
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="side-panel">
        <div className="segmented">
          <button className={`btn${panel === "history" ? " toggled" : ""}`} onClick={() => setPanel("history")}>
            History <span style={{ opacity: 0.6 }}>{history.length}</span>
          </button>
          <button className={`btn${panel === "saved" ? " toggled" : ""}`} onClick={() => setPanel("saved")}>
            Saved <span style={{ opacity: 0.6 }}>{saved.length}</span>
          </button>
        </div>

        {panel === "history" && (
          <>
            {history.length === 0 ? (
              <div className="side-empty">Queries you run show up here.</div>
            ) : (
              <ul className="query-list">
                {history.map((h) => (
                  <li key={h.id} className="query-item" onClick={() => setSql(h.sql)} title="Load into editor">
                    <div className="sql">{h.sql}</div>
                    <div className="qmeta">
                      <span className={h.ok ? "ok" : "fail"}>{h.ok ? `✓ ${h.summary}` : "✕ failed"}</span>
                      <span>{relativeTime(h.at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {history.length > 0 && (
              <button
                className="btn ghost sm"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setHistory([]);
                  store.set(HISTORY_KEY, []);
                }}
              >
                Clear history
              </button>
            )}
          </>
        )}

        {panel === "saved" &&
          (saved.length === 0 ? (
            <div className="side-empty">Write a query and press Save to keep it here.</div>
          ) : (
            <ul className="query-list">
              {saved.map((q) => (
                <li key={q.id} className="query-item" onClick={() => setSql(q.sql)} title="Load into editor">
                  <div className="qname">{q.name}</div>
                  <div className="sql">{q.sql}</div>
                  <div className="qmeta">
                    <span>{relativeTime(q.at)}</span>
                    <span style={{ display: "flex", gap: 4 }}>
                      <button
                        className="btn sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSql(q.sql);
                          void run(q.sql);
                        }}
                      >
                        Run
                      </button>
                      <button
                        className="btn ghost icon-only danger"
                        title="Delete saved query"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSavedChange(saved.filter((x) => x.id !== q.id));
                        }}
                      >
                        <Trash />
                      </button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ))}
      </div>

      {saving && (
        <Modal
          title="Save query"
          description="Saved queries live in this browser and appear in the sidebar."
          confirmLabel="Save"
          onConfirm={saveQuery}
          onClose={() => setSaving(false)}
        >
          <label className="field">
            <span>Name</span>
            <input
              className="input"
              autoFocus
              value={saveName}
              placeholder="e.g. Plan changes this week"
              onChange={(e) => setSaveName(e.target.value)}
            />
          </label>
        </Modal>
      )}
    </div>
  );
}
