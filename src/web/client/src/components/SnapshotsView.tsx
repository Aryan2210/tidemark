import { useState } from "react";
import { api } from "../api";
import type { SnapshotEntry, TableInfo } from "../types";
import { Modal, relativeTime, useToast } from "./ui";
import { Clock, DiffIcon, Tag, Undo } from "./icons";

interface Props {
  snapshots: SnapshotEntry[];
  tables: TableInfo[];
  selectedTable: string | null;
  onChanged: () => void;
  onView: (s: SnapshotEntry) => void;
  onDiff: (s: SnapshotEntry) => void;
}

export default function SnapshotsView({ snapshots, tables, selectedTable, onChanged, onView, onDiff }: Props) {
  const toast = useToast();
  const [tag, setTag] = useState("");
  const [scope, setScope] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<SnapshotEntry | null>(null);

  async function create() {
    const name = tag.trim();
    if (!name) return;
    setBusy(true);
    try {
      await api.createSnapshot(name, scope || null);
      toast("success", `Snapshot "${name}" created.`);
      setTag("");
      onChanged();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function rollback() {
    if (!rollbackTarget) return;
    setBusy(true);
    try {
      const table = rollbackTarget.tableScope ?? undefined;
      const s = await api.rollback(rollbackTarget.tag, table);
      toast(
        "success",
        `Rolled back to "${rollbackTarget.tag}": ${s.inserted} inserted, ${s.updated} updated, ${s.deleted} deleted.`,
      );
      setRollbackTarget(null);
      onChanged();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const sorted = [...snapshots].sort((a, b) => b.txId - a.txId);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Snapshots</h1>
          <p>Named points in history you can view, diff against, or roll back to.</p>
        </div>
      </div>

      <form
        className="snapshot-create"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="field">
          <span>Tag</span>
          <input
            className="input mono"
            value={tag}
            placeholder="before-migration"
            onChange={(e) => setTag(e.target.value.replace(/\s+/g, "-"))}
          />
        </label>
        <label className="field">
          <span>Scope</span>
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Whole database</option>
            {tables.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" disabled={busy || !tag.trim()}>
          <Tag /> Create snapshot
        </button>
      </form>

      {sorted.length === 0 ? (
        <div className="empty-state">No snapshots yet. Tag the current state above before a risky change.</div>
      ) : (
        <div className="snapshot-grid">
          {sorted.map((s) => (
            <div className="snapshot-card" key={s.tag}>
              <div className="tag">
                <Tag className="icon" />
                {s.tag}
              </div>
              <div className="details">
                <div>
                  Version <span className="mono">v{s.txId}</span> · {relativeTime(s.changedAt)}
                </div>
                <div>Scope: {s.tableScope ?? "whole database"}</div>
              </div>
              <div className="actions">
                <button className="btn sm" onClick={() => onView(s)}>
                  <Clock /> View
                </button>
                <button
                  className="btn sm"
                  onClick={() => onDiff(s)}
                  disabled={!(s.tableScope ?? selectedTable)}
                  title="Compare this snapshot with the current state"
                >
                  <DiffIcon /> Diff to now
                </button>
                <button className="btn sm danger" onClick={() => setRollbackTarget(s)}>
                  <Undo /> Roll back
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {rollbackTarget && (
        <Modal
          title={`Roll back to "${rollbackTarget.tag}"?`}
          description={
            <>
              {rollbackTarget.tableScope ? `Table ${rollbackTarget.tableScope}` : "Every table"} returns to how it looked
              at v{rollbackTarget.txId}. The rollback is recorded as new versioned writes, so nothing in history is
              erased and you can undo it the same way.
            </>
          }
          confirmLabel="Roll back"
          danger
          busy={busy}
          onConfirm={() => void rollback()}
          onClose={() => setRollbackTarget(null)}
        />
      )}
    </div>
  );
}
