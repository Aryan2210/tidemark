import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import Sidebar from "./components/Sidebar";
import DataGrid from "./components/DataGrid";
import TimeMachine from "./components/TimeMachine";
import DiffPanel from "./components/DiffPanel";
import SqlEditor from "./components/SqlEditor";
import SchemaView from "./components/SchemaView";
import type { TableInfo } from "./types";

type Tab = "data" | "sql" | "schema";

export default function App() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("data");
  const [timeMachineOn, setTimeMachineOn] = useState(false);
  const [blameMode, setBlameMode] = useState(false);
  const [diffMode, setDiffMode] = useState(false);
  const [asOfTx, setAsOfTx] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const loadTables = useCallback(() => {
    api
      .listTables()
      .then((res) => {
        setTables(res.tables);
        setSelected((cur) => cur ?? res.tables[0]?.name ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const selectedTable = tables.find((t) => t.name === selected) ?? null;

  async function doSnapshot() {
    const tag = prompt("Snapshot tag name:");
    if (!tag) return;
    try {
      await api.createSnapshot(tag, selected);
      alert(`Snapshot "${tag}" created.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function doRollback() {
    const to = prompt(
      `Roll back ${selected ? `table "${selected}"` : "the whole database"} to (ISO date, relative phrase, snapshot tag, or version id):`,
    );
    if (!to) return;
    if (!confirm(`This applies as new versioned writes (not a history rewrite). Continue?`)) return;
    try {
      const summary = await api.rollback(to, selected ?? undefined);
      alert(
        `Rolled back ${summary.tables} table(s): ${summary.inserted} inserted, ${summary.updated} updated, ${summary.deleted} deleted.`,
      );
      loadTables();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleImportFile(file: File) {
    if (!selected) return;
    const format = file.name.endsWith(".json") ? "json" : file.name.endsWith(".sql") ? "sql" : "csv";
    const content = await file.text();
    try {
      const res = await api.importRows(selected, format, content);
      alert(`Imported ${res.inserted} row(s) into "${selected}".`);
      loadTables();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="app">
      <Sidebar tables={tables} selected={selected} onSelect={setSelected} />
      <div className="main">
        <div className="tabbar">
          {(["data", "sql", "schema"] as Tab[]).map((t) => (
            <button key={t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
              {t === "data" ? "Data" : t === "sql" ? "SQL Editor" : "Schema"}
            </button>
          ))}
        </div>
        <div className="content">
          {error && (
            <div className="error-banner">
              {error}
              <button className="btn" style={{ marginLeft: 10 }} onClick={() => setError(null)}>
                dismiss
              </button>
            </div>
          )}

          {tab === "schema" && <SchemaView tables={tables} />}

          {tab === "sql" && <SqlEditor tables={tables} />}

          {tab === "data" &&
            (selectedTable ? (
              <div>
                <div className="toolbar">
                  <button
                    className={`btn${timeMachineOn ? " toggled" : ""}`}
                    onClick={() => {
                      setTimeMachineOn((v) => !v);
                      setDiffMode(false);
                      setAsOfTx(undefined);
                    }}
                  >
                    🕐 Time Machine
                  </button>
                  <button
                    className={`btn${diffMode ? " toggled" : ""}`}
                    onClick={() => {
                      setDiffMode((v) => !v);
                      setTimeMachineOn(false);
                    }}
                  >
                    ⇄ Diff
                  </button>
                  <button className={`btn${blameMode ? " toggled" : ""}`} onClick={() => setBlameMode((v) => !v)}>
                    👤 Blame {blameMode ? "(click a cell)" : ""}
                  </button>
                  <button className="btn" onClick={doSnapshot}>
                    🏷 Snapshot
                  </button>
                  <button className="btn" onClick={doRollback}>
                    ⎌ Rollback
                  </button>
                  <button className="btn" onClick={() => importInputRef.current?.click()}>
                    ⇪ Import
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".csv,.json,.sql"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportFile(file);
                      e.target.value = "";
                    }}
                  />
                </div>

                {timeMachineOn && <TimeMachine onChange={setAsOfTx} />}
                {diffMode && <DiffPanel table={selectedTable.name} />}

                {!diffMode && (
                  <DataGrid
                    table={selectedTable}
                    readOnly={timeMachineOn && asOfTx !== undefined}
                    asOfTx={timeMachineOn ? asOfTx : undefined}
                    blameMode={blameMode}
                  />
                )}
              </div>
            ) : (
              <div className="empty-state">
                No table selected. Create one from the SQL Editor tab:
                <br />
                <code>CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);</code>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
