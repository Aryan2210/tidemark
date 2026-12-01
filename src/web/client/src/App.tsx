import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Meta } from "./api";
import Sidebar from "./components/Sidebar";
import DataGrid from "./components/DataGrid";
import TimeMachine from "./components/TimeMachine";
import DiffPanel from "./components/DiffPanel";
import SqlEditor from "./components/SqlEditor";
import SchemaView from "./components/SchemaView";
import SnapshotsView from "./components/SnapshotsView";
import ActivityView from "./components/ActivityView";
import { Modal, store, useToast } from "./components/ui";
import { Clock, DiffIcon, Github, Logo, Refresh, Tag, Undo, Upload, User } from "./components/icons";
import type { SavedQuery } from "./lib";
import type { SnapshotEntry, TableInfo, TimelineResponse } from "./types";

type Tab = "data" | "sql" | "snapshots" | "activity" | "schema";
type Mode = "grid" | "time" | "diff";

const SAVED_KEY = "tidemark.savedQueries";
const REPO_URL = "https://github.com/Aryan2210/tidemark";

export default function App() {
  const toast = useToast();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("data");
  const [mode, setMode] = useState<Mode>("grid");
  const [blameMode, setBlameMode] = useState(false);
  const [asOfTx, setAsOfTx] = useState<number | undefined>(undefined);
  const [jumpTx, setJumpTx] = useState<number | undefined>(undefined);
  const [diffFrom, setDiffFrom] = useState<string | undefined>(undefined);
  const [saved, setSaved] = useState<SavedQuery[]>(() => store.get(SAVED_KEY, []));
  const [incomingSql, setIncomingSql] = useState<{ sql: string; nonce: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"snapshot" | "rollback" | "reset" | null>(null);
  const [dialogValue, setDialogValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const importInputRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(() => {
    api
      .listTables()
      .then((res) => {
        setTables(res.tables);
        setSelected((cur) => (cur && res.tables.some((t) => t.name === cur) ? cur : (res.tables[0]?.name ?? null)));
      })
      .catch((e: Error) => setError(e.message));
    api.getTimeline().then(setTimeline).catch(() => {});
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    api.meta().then(setMeta).catch(() => {});
    reload();
  }, [reload]);

  useEffect(() => {
    document.title = meta ? `${meta.dbFile} · ${meta.name}` : "Tidemark";
  }, [meta]);

  const selectedTable = tables.find((t) => t.name === selected) ?? null;
  const snapshots = timeline?.snapshots ?? [];
  const versionCount = timeline?.tx.length ?? 0;

  function updateSaved(next: SavedQuery[]) {
    setSaved(next);
    store.set(SAVED_KEY, next);
  }

  function openAtVersion(txId: number, table?: string | null) {
    if (table) setSelected(table);
    setTab("data");
    setMode("time");
    setJumpTx(txId);
  }

  function openSnapshot(s: SnapshotEntry) {
    openAtVersion(s.txId, s.tableScope);
  }

  function diffSnapshot(s: SnapshotEntry) {
    if (s.tableScope) setSelected(s.tableScope);
    setTab("data");
    setMode("diff");
    setDiffFrom(s.tag);
  }

  async function confirmDialog() {
    setBusy(true);
    try {
      if (dialog === "snapshot") {
        const tag = dialogValue.trim();
        if (!tag) return;
        await api.createSnapshot(tag, selected);
        toast("success", `Snapshot "${tag}" created.`);
      } else if (dialog === "rollback") {
        const to = dialogValue.trim();
        if (!to) return;
        const s = await api.rollback(to, selected ?? undefined);
        toast("success", `Rolled back ${s.tables} table(s): ${s.inserted} inserted, ${s.updated} updated, ${s.deleted} deleted.`);
      } else if (dialog === "reset") {
        await api.resetDemo();
        store.set("tidemark.queryHistory", []);
        toast("success", "Demo database reset to its original state.");
        setMode("grid");
      }
      setDialog(null);
      setDialogValue("");
      reload();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFile(file: File) {
    if (!selected) return;
    const format = file.name.endsWith(".json") ? "json" : file.name.endsWith(".sql") ? "sql" : "csv";
    try {
      const res = await api.importRows(selected, format, await file.text());
      toast("success", `Imported ${res.inserted} row(s) into ${selected}.`);
      reload();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String(e));
    }
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "data", label: "Data" },
    { id: "sql", label: "SQL" },
    { id: "snapshots", label: "Snapshots", count: snapshots.length },
    { id: "activity", label: "Activity", count: versionCount },
    { id: "schema", label: "Schema" },
  ];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo className="brand-mark" />
          {meta?.name ?? "Tidemark"}
        </div>
        <span className="sep">/</span>
        <span className="db-pill">{meta?.dbFile ?? "…"}</span>
        {meta?.demo && (
          <span className="badge" title="Public sandbox — resets automatically">
            <span className="pulse" /> Live demo
          </span>
        )}
        <span className="topbar-spacer" />
        {meta?.demo && (
          <button className="btn sm" onClick={() => setDialog("reset")}>
            <Refresh /> Reset demo
          </button>
        )}
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn ghost sm">
          <Github /> GitHub
        </a>
      </header>

      <Sidebar
        tables={tables}
        selected={selected}
        onSelect={(t) => {
          setSelected(t);
          setTab("data");
        }}
        snapshots={snapshots}
        onSnapshot={openSnapshot}
        saved={saved}
        onSaved={(q) => {
          setTab("sql");
          setIncomingSql({ sql: q.sql, nonce: Date.now() });
        }}
      />

      <main className="main">
        <nav className="tabbar">
          {tabs.map((t) => (
            <button key={t.id} className={`tab${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>
              {t.label}
              {t.count !== undefined && <span className="count">{t.count}</span>}
            </button>
          ))}
        </nav>

        <div className="content">
          {meta?.demo && tab === "data" && (
            <div className="demo-banner">
              Shared sandbox: double-click a cell to edit it, delete a row, or run an <code>UPDATE</code> from the SQL
              tab — then scrub the Time Machine or open a row&apos;s history to see every change. It resets itself
              {meta.resetMinutes ? ` every ${meta.resetMinutes} minutes` : ""}.
            </div>
          )}

          {error && (
            <div className="error-banner">
              {error}
              <button className="btn sm" onClick={() => setError(null)}>
                Dismiss
              </button>
            </div>
          )}

          {tab === "schema" && <SchemaView tables={tables} />}

          {tab === "activity" && <ActivityView timeline={timeline} onOpen={(tx) => openAtVersion(tx)} />}

          {tab === "snapshots" && (
            <SnapshotsView
              snapshots={snapshots}
              tables={tables}
              selectedTable={selected}
              onChanged={reload}
              onView={openSnapshot}
              onDiff={diffSnapshot}
            />
          )}

          {/* Kept mounted so the editor, results and history survive tab switches. */}
          <div style={{ display: tab === "sql" ? "block" : "none" }}>
            <SqlEditor
              tables={tables}
              saved={saved}
              onSavedChange={updateSaved}
              incoming={incomingSql}
              onWrite={reload}
            />
          </div>

          {tab === "data" &&
            (selectedTable ? (
              <div>
                <div className="page-head">
                  <div>
                    <h1>{selectedTable.name}</h1>
                    <p>
                      {selectedTable.rowCount} rows · {selectedTable.columns.length} columns
                    </p>
                  </div>
                </div>
                <div className="toolbar">
                  <div className="segmented">
                    <button className={`btn${mode === "grid" ? " toggled" : ""}`} onClick={() => setMode("grid")}>
                      Live
                    </button>
                    <button
                      className={`btn${mode === "time" ? " toggled" : ""}`}
                      onClick={() => {
                        setJumpTx(undefined);
                        setMode("time");
                      }}
                    >
                      <Clock /> Time Machine
                    </button>
                    <button
                      className={`btn${mode === "diff" ? " toggled" : ""}`}
                      onClick={() => {
                        setDiffFrom(undefined);
                        setMode("diff");
                      }}
                    >
                      <DiffIcon /> Diff
                    </button>
                  </div>
                  <button className={`btn${blameMode ? " toggled" : ""}`} onClick={() => setBlameMode((v) => !v)}>
                    <User /> Blame{blameMode ? " · click a cell" : ""}
                  </button>
                  <span className="grow" />
                  <button className="btn" onClick={() => setDialog("snapshot")}>
                    <Tag /> Snapshot
                  </button>
                  <button className="btn" onClick={() => setDialog("rollback")}>
                    <Undo /> Roll back
                  </button>
                  <button className="btn" onClick={() => importInputRef.current?.click()}>
                    <Upload /> Import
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

                {mode === "time" && <TimeMachine onChange={setAsOfTx} initialTxId={jumpTx} refreshKey={tick} />}
                {mode === "diff" && <DiffPanel key={`${selectedTable.name}-${diffFrom ?? ""}`} table={selectedTable.name} initialFrom={diffFrom} />}

                {mode !== "diff" && (
                  <DataGrid
                    key={selectedTable.name}
                    table={selectedTable}
                    readOnly={mode === "time" && asOfTx !== undefined}
                    asOfTx={mode === "time" ? asOfTx : undefined}
                    blameMode={blameMode}
                    onChanged={reload}
                  />
                )}
              </div>
            ) : (
              <div className="empty-state">
                No tables yet. Create one from the SQL tab:
                <br />
                <code>CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);</code>
              </div>
            ))}
        </div>
      </main>

      <footer className="statusbar">
        <span>{meta?.name ?? "Tidemark"} {meta?.version ? `v${meta.version}` : ""}</span>
        <span>{tables.length} tables</span>
        <span>{versionCount} versions</span>
        <span>{snapshots.length} snapshots</span>
        <span style={{ flex: 1 }} />
        {mode === "time" && asOfTx !== undefined && tab === "data" ? (
          <span className="past">● viewing v{asOfTx}</span>
        ) : (
          <span className="live">● live</span>
        )}
      </footer>

      {dialog === "snapshot" && (
        <Modal
          title="Create snapshot"
          description={`Tag the current state of ${selected ? `"${selected}"` : "the database"} so you can come back to it.`}
          confirmLabel="Create snapshot"
          busy={busy}
          onConfirm={() => void confirmDialog()}
          onClose={() => setDialog(null)}
        >
          <label className="field">
            <span>Tag</span>
            <input
              className="input mono"
              autoFocus
              placeholder="before-cleanup"
              value={dialogValue}
              onChange={(e) => setDialogValue(e.target.value.replace(/\s+/g, "-"))}
            />
          </label>
        </Modal>
      )}
      {dialog === "rollback" && (
        <Modal
          title={`Roll back ${selected ? `"${selected}"` : "database"}`}
          description="Applied as new versioned writes — history is never rewritten, so a rollback can itself be undone."
          confirmLabel="Roll back"
          danger
          busy={busy}
          onConfirm={() => void confirmDialog()}
          onClose={() => setDialog(null)}
        >
          <label className="field">
            <span>Target — snapshot tag, version (v12), date, or phrase like “1 hour ago”</span>
            <input
              className="input mono"
              autoFocus
              list="rollback-points"
              value={dialogValue}
              onChange={(e) => setDialogValue(e.target.value)}
            />
            <datalist id="rollback-points">
              {snapshots.map((s) => (
                <option key={s.tag} value={s.tag} />
              ))}
            </datalist>
          </label>
        </Modal>
      )}
      {dialog === "reset" && (
        <Modal
          title="Reset the demo?"
          description="Restores the sample database to its original state for everyone using the sandbox."
          confirmLabel="Reset"
          danger
          busy={busy}
          onConfirm={() => void confirmDialog()}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
