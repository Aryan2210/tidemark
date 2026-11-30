import { useMemo, useRef, useState } from "react";
import { api, displayCell } from "../api";
import type { QueryResponse, TableInfo } from "../types";

interface Props {
  tables: TableInfo[];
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
  "SELECT * FROM {table} AS OF '3 days ago';",
  "DIFF {table} BETWEEN 'v1' AND NOW;",
  "HISTORY {table} WHERE id = 1;",
  "BLAME {table} WHERE id = 1;",
];

export default function SqlEditor({ tables }: Props) {
  const [sql, setSql] = useState("");
  const [result, setResult] = useState<QueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const suggestions = useMemo(() => {
    const lastWordMatch = /[A-Za-z_][A-Za-z0-9_]*$/.exec(sql);
    const lastWord = lastWordMatch?.[0] ?? "";
    if (lastWord.length === 0) return [];
    const candidates = [...KEYWORDS, ...tables.map((t) => t.name)];
    return candidates
      .filter((c) => c.toLowerCase().startsWith(lastWord.toLowerCase()) && c.toLowerCase() !== lastWord.toLowerCase())
      .slice(0, 8);
  }, [sql, tables]);

  function applySuggestion(word: string) {
    const lastWordMatch = /[A-Za-z_][A-Za-z0-9_]*$/.exec(sql);
    const start = lastWordMatch ? sql.length - lastWordMatch[0].length : sql.length;
    setSql(sql.slice(0, start) + word + " ");
    textareaRef.current?.focus();
  }

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const res = await api.runQuery(sql);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
    } finally {
      setRunning(false);
    }
  }

  const firstTable = tables[0]?.name ?? "my_table";

  return (
    <div>
      <div className="toolbar" style={{ flexWrap: "wrap" }}>
        <span style={{ color: "var(--text-dim)", fontSize: 12 }}>Try:</span>
        {EXAMPLES.map((ex) => {
          const filled = ex.replace("{table}", firstTable);
          return (
            <button key={ex} className="btn" onClick={() => setSql(filled)} style={{ fontFamily: "var(--mono)", fontSize: 11 }}>
              {ex.replace("{table}", "…")}
            </button>
          );
        })}
      </div>

      <textarea
        ref={textareaRef}
        className="sql-editor"
        value={sql}
        placeholder={`SELECT * FROM ${firstTable};`}
        onChange={(e) => setSql(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            run();
          }
        }}
      />

      {suggestions.length > 0 && (
        <div className="autocomplete-list" style={{ position: "static", marginTop: 4, display: "flex", flexWrap: "wrap", gap: 4, padding: 6 }}>
          {suggestions.map((s) => (
            <span
              key={s}
              className="autocomplete-item"
              style={{ borderRadius: 4 }}
              onClick={() => applySuggestion(s)}
            >
              {s}
            </span>
          ))}
        </div>
      )}

      <div className="toolbar" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={run} disabled={running || sql.trim().length === 0}>
          {running ? "Running…" : "Run (⌘⏎)"}
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {result && result.kind === "info" && <div style={{ color: "var(--green)" }}>{result.message}</div>}

      {result && result.kind === "rows" && (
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
                {result.columns.map((c) => (
                  <td key={c}>{displayCell(row[c]) || <em>NULL</em>}</td>
                ))}
              </tr>
            ))}
            {result.rows.length === 0 && (
              <tr>
                <td colSpan={result.columns.length} className="empty-state">
                  (0 rows)
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
