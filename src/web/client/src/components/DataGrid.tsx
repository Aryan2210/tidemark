import { useCallback, useEffect, useState } from "react";
import { api, displayCell } from "../api";
import type { Row, TableInfo } from "../types";
import BlamePopover from "./BlamePopover";
import RowTimeline from "./RowTimeline";
import { Dropdown, useToast } from "./ui";
import { Download, History, Plus, Trash } from "./icons";

interface Props {
  table: TableInfo;
  readOnly: boolean;
  asOfTx?: number | undefined;
  blameMode: boolean;
  /** Called after any write so the parent can refresh row counts and the timeline. */
  onChanged?: () => void;
}

const PAGE_SIZE = 50;

export default function DataGrid({ table, readOnly, asOfTx, blameMode, onChanged }: Props) {
  const toast = useToast();
  const [historyRow, setHistoryRow] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ rowId: number; column: string } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [blameTarget, setBlameTarget] = useState<{ rowId: number; column: string; x: number; y: number } | null>(
    null,
  );
  const [showNewRow, setShowNewRow] = useState(false);
  const [newRowValues, setNewRowValues] = useState<Record<string, string>>({});
  const [reloadTick, setReloadTick] = useState(0);

  const load = useCallback(() => {
    setError(null);
    api
      .getRows(table.name, { limit: PAGE_SIZE, offset, ...(asOfTx !== undefined ? { asOfTx } : {}) })
      .then((res) => {
        setRows(res.rows);
        setColumns(res.columns);
        setTotal(res.total);
      })
      .catch((e: Error) => setError(e.message));
  }, [table.name, offset, asOfTx]);

  useEffect(() => {
    setOffset(0);
  }, [table.name, asOfTx]);

  useEffect(() => {
    load();
  }, [load, reloadTick]);

  const refresh = () => {
    setReloadTick((t) => t + 1);
    onChanged?.();
  };

  const pkColumn = table.columns.find((c) => c.pk)?.name;

  // Keyed off the row's own shape (which fields it actually has), not the current asOfTx
  // prop: when asOfTx changes, this component briefly re-renders with the *previous*
  // fetch's rows before the new fetch resolves. If key selection depended on the prop
  // instead of the row shape, that transient render could compute NaN/duplicate keys
  // (live rows have no historical marker; historical rows have no __row_id) and corrupt
  // React's reconciliation on the next commit, leaking a stale <tr>.
  //
  // __row_id wins when present — it's the real SQLite rowid, which PATCH/DELETE need to
  // target the right row regardless of what the declared primary key column holds (e.g. a
  // non-integer PK isn't a rowid alias). Historical/AS-OF rows never carry __row_id (see
  // toJsonRow in the API layer) and are always read-only, so falling back to the PK column
  // there is safe — it's only used for React's key and for blame lookups, never mutation.
  function rowIdOf(row: Row, index: number): number {
    if (row["__row_id"] !== undefined && row["__row_id"] !== null) return Number(row["__row_id"]);
    if (pkColumn && row[pkColumn] !== undefined && row[pkColumn] !== null) return Number(row[pkColumn]);
    return -1 - index;
  }

  async function commitEdit() {
    if (!editing) return;
    try {
      await api.updateCell(table.name, editing.rowId, editing.column, coerceInput(editValue));
      setEditing(null);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function deleteRow(rowId: number) {
    if (!confirm(`Delete row ${rowId} from "${table.name}"? This is recorded as new history, not erased.`))
      return;
    try {
      await api.deleteRow(table.name, rowId);
      toast("success", `Deleted row ${rowId} — still recoverable from history.`);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function submitNewRow() {
    try {
      const values: Record<string, unknown> = {};
      for (const col of table.columns) {
        const raw = newRowValues[col.name];
        if (raw !== undefined && raw !== "") values[col.name] = coerceInput(raw);
      }
      await api.insertRow(table.name, values);
      toast("success", `Inserted a row into ${table.name}.`);
      setShowNewRow(false);
      setNewRowValues({});
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}
      <div className="toolbar">
        {!readOnly && (
          <button className={`btn${showNewRow ? " toggled" : ""}`} onClick={() => setShowNewRow((v) => !v)}>
            <Plus /> New row
          </button>
        )}
        {readOnly && <span className="readonly-note">● Viewing a past version — read-only</span>}
        <span className="grow" />
        <Dropdown
          label={
            <>
              <Download /> Export
            </>
          }
        >
          {(["csv", "json", "sql"] as const).map((f) => (
            <a key={f} href={api.exportUrl(table.name, f, asOfTx)} download>
              {f.toUpperCase()} <span className="hint">.{f}</span>
            </a>
          ))}
        </Dropdown>
      </div>

      {showNewRow && !readOnly && (
        <div className="new-row">
          {table.columns.map((c) => (
            <input
              key={c.name}
              className="input"
              placeholder={c.name + (c.pk ? " (pk)" : "")}
              value={newRowValues[c.name] ?? ""}
              onChange={(e) => setNewRowValues((v) => ({ ...v, [c.name]: e.target.value }))}
              onKeyDown={(e) => e.key === "Enter" && submitNewRow()}
            />
          ))}
          <button className="btn primary" onClick={submitNewRow}>
            Insert row
          </button>
        </div>
      )}

      <div className="grid-wrap">
        <table className={`grid${blameMode ? " blame" : ""}`}>
          <thead>
            <tr>
              {columns
                .filter((c) => c !== "__row_id")
                .map((c) => {
                  const info = table.columns.find((col) => col.name === c);
                  return (
                    <th key={c}>
                      {info?.pk && <span className="pk">◆</span>}
                      {c}
                      {info?.type && <span className="type">{info.type}</span>}
                    </th>
                  );
                })}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const rowId = rowIdOf(row, index);
              return (
                <tr key={rowId}>
                  {columns
                    .filter((c) => c !== "__row_id")
                    .map((c) => {
                      const isEditing = editing?.rowId === rowId && editing.column === c;
                      const raw = row[c];
                      const display = displayCell(raw);
                      return (
                        <td
                          key={c}
                          className={`${!readOnly ? "editable" : ""}${display === "" ? " null-value" : ""}`}
                          onDoubleClick={() => {
                            if (readOnly) return;
                            setEditing({ rowId, column: c });
                            setEditValue(display);
                          }}
                          onClick={(e) => {
                            if (blameMode) {
                              setBlameTarget({ rowId, column: c, x: e.clientX, y: e.clientY });
                            }
                          }}
                          title={blameMode ? "Click for blame" : !readOnly ? "Double-click to edit" : ""}
                        >
                          {isEditing ? (
                            <input
                              className="cell-edit"
                              autoFocus
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={commitEdit}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitEdit();
                                if (e.key === "Escape") setEditing(null);
                              }}
                            />
                          ) : (
                            display || "NULL"
                          )}
                        </td>
                      );
                    })}
                  <td className="actions">
                    {rowId >= 0 && (
                      <button className="btn ghost icon-only" onClick={() => setHistoryRow(rowId)} title="Row history">
                        <History />
                      </button>
                    )}
                    {!readOnly && (
                      <button className="btn ghost icon-only danger" onClick={() => deleteRow(rowId)} title="Delete row">
                        <Trash />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1} className="empty-state">
                  No rows.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
          Prev
        </button>
        <span>
          {total === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
        </span>
        <button className="btn sm" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>
          Next
        </button>
      </div>

      {historyRow !== null && (
        <RowTimeline table={table.name} rowId={historyRow} onClose={() => setHistoryRow(null)} />
      )}

      {blameTarget && (
        <BlamePopover
          table={table.name}
          rowId={blameTarget.rowId}
          column={blameTarget.column}
          x={blameTarget.x}
          y={blameTarget.y}
          onClose={() => setBlameTarget(null)}
        />
      )}
    </div>
  );
}

function coerceInput(raw: string): string | number | null {
  if (raw === "") return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}
