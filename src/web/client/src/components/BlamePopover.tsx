import { useEffect, useState } from "react";
import { api } from "../api";
import type { BlameRecord } from "../types";

interface Props {
  table: string;
  rowId: number;
  column: string;
  x: number;
  y: number;
  onClose: () => void;
}

export default function BlamePopover({ table, rowId, column, x, y, onClose }: Props) {
  const [record, setRecord] = useState<BlameRecord | null | "loading">("loading");

  useEffect(() => {
    let cancelled = false;
    setRecord("loading");
    api
      .getBlame(table, `rowid = ${rowId}`)
      .then((res) => {
        if (cancelled) return;
        setRecord(res.records.find((r) => r.column === column) ?? null);
      })
      .catch(() => !cancelled && setRecord(null));
    return () => {
      cancelled = true;
    };
  }, [table, rowId, column]);

  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, zIndex: 40 }}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div className="blame-popover" style={{ left: Math.min(x, window.innerWidth - 280), top: y + 8 }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>
          {table}.{column} <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>row {rowId}</span>
        </div>
        {record === "loading" && <div style={{ color: "var(--text-dim)" }}>Loading…</div>}
        {record === null && <div style={{ color: "var(--text-dim)" }}>No history for this cell.</div>}
        {record && record !== "loading" && (
          <dl style={{ margin: 0 }}>
            <dt>Current value</dt>
            <dd>{record.currentValue || "NULL"}</dd>
            <dt>Previous value</dt>
            <dd>{record.previousValue || "NULL"}</dd>
            <dt>Changed by</dt>
            <dd>{record.changedBy}</dd>
            <dt>Changed at</dt>
            <dd>{new Date(record.changedAt).toLocaleString()}</dd>
            <dt>Operation</dt>
            <dd>
              <span className={`pill ${record.op.toLowerCase()}`}>{record.op}</span> (version v{record.txId})
            </dd>
          </dl>
        )}
      </div>
    </>
  );
}
