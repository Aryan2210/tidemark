import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { HistoryRecord } from "../types";
import { relativeTime } from "./ui";
import { X } from "./icons";

interface Props {
  table: string;
  rowId: number;
  onClose: () => void;
}

/** Every change ever made to one row, newest first, grouped by version. */
export default function RowTimeline({ table, rowId, onClose }: Props) {
  const [records, setRecords] = useState<HistoryRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getHistory(table, `rowid = ${rowId}`)
      .then((r) => setRecords(r.records))
      .catch((e: Error) => setError(e.message));
  }, [table, rowId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const groups = useMemo(() => {
    const byTx = new Map<number, HistoryRecord[]>();
    for (const r of records ?? []) {
      const list = byTx.get(r.txId) ?? [];
      list.push(r);
      byTx.set(r.txId, list);
    }
    return [...byTx.entries()].sort((a, b) => b[0] - a[0]);
  }, [records]);

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label="Row history">
        <div className="drawer-head">
          <div>
            <h2>Row history</h2>
            <p>
              {table} · rowid {rowId} · {groups.length} version{groups.length === 1 ? "" : "s"}
            </p>
          </div>
          <button className="btn ghost icon-only" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        <div className="drawer-body">
          {error && <div className="error-banner">{error}</div>}
          {!records && !error && <div className="empty-state">Loading history…</div>}
          {records && records.length === 0 && <div className="empty-state">No recorded changes for this row.</div>}
          <ol className="timeline">
            {groups.map(([txId, changes]) => {
              const first = changes[0]!;
              const op = first.op.toLowerCase();
              return (
                <li key={txId} className={`timeline-item ${op}`}>
                  <div className="when">
                    <span className="v">v{txId}</span>
                    <span className={`pill ${op}`}>{first.op}</span>
                    <span>by {first.changedBy}</span>
                    <span title={new Date(first.changedAt).toLocaleString()}>· {relativeTime(first.changedAt)}</span>
                  </div>
                  <div className="change-list">
                    {changes.map((c) => (
                      <div className="change-row" key={c.column}>
                        <span className="col">{c.column}</span>
                        <span>
                          {c.op === "UPDATE" && (
                            <>
                              <span className="old">{c.oldValue || "NULL"}</span>
                              <span className="arrow">→</span>
                            </>
                          )}
                          {c.op === "DELETE" ? (
                            <span className="old">{c.oldValue || "NULL"}</span>
                          ) : (
                            <span className="new">{c.newValue || "NULL"}</span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </>
  );
}
