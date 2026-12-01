import type Database from "better-sqlite3";
import { decodeValue } from "./serialize.js";
import type { ChangeOp, Row, SqlValue } from "./types.js";

interface HistoryRawRow {
  row_id: number;
  column_name: string;
  new_value: string | null;
  op: ChangeOp;
  id: number;
  tx_id: number;
}

export interface ReconstructedRow {
  rowId: number;
  values: Row;
}

/**
 * Rebuilds every row of `table` as it existed at `cutoffTxId` (a __tidemark_tx id, inclusive),
 * from column-level history. Filtering/ordering by tx_id rather than the changed_at timestamp
 * matters: __tidemark_tx is a single strictly-increasing sequence, so it stays unambiguous even
 * when two writes land in the same millisecond — routine for back-to-back scripted writes,
 * where timestamp comparison alone can't tell which one came first.
 *
 * Replays events per row in tx order. A single logical INSERT writes one history row per
 * column, all sharing one tx_id — the accumulator resets only on the *first* row of a new
 * INSERT's tx_id (not on every column row), so sibling columns from the same insert don't wipe
 * each other out, while a genuinely reused rowid (delete then re-insert, a new tx_id) still
 * doesn't inherit the old row's stale columns. A row is excluded if the last event touching it
 * at-or-before the cutoff was a DELETE.
 */
export function reconstructTableAsOf(
  db: Database.Database,
  table: string,
  cutoffTxId: number,
): ReconstructedRow[] {
  const events = db
    .prepare(
      `SELECT row_id, column_name, new_value, op, id, tx_id
       FROM __tidemark_history
       WHERE table_name = ? AND tx_id <= ?
       ORDER BY row_id ASC, tx_id ASC, id ASC`,
    )
    .all(table, cutoffTxId) as HistoryRawRow[];

  const byRow = new Map<number, HistoryRawRow[]>();
  for (const ev of events) {
    const list = byRow.get(ev.row_id);
    if (list) list.push(ev);
    else byRow.set(ev.row_id, [ev]);
  }

  const result: ReconstructedRow[] = [];
  for (const [rowId, rowEvents] of byRow) {
    let values: Record<string, SqlValue> = {};
    let lastOp: ChangeOp | null = null;
    let currentInsertTxId: number | null = null;
    for (const ev of rowEvents) {
      if (ev.op === "INSERT" && ev.tx_id !== currentInsertTxId) {
        values = {};
        currentInsertTxId = ev.tx_id;
      }
      lastOp = ev.op;
      if (ev.op !== "DELETE") {
        values[ev.column_name] = decodeValue(ev.new_value);
      }
    }
    if (lastOp !== "DELETE") {
      result.push({ rowId, values });
    }
  }

  result.sort((a, b) => a.rowId - b.rowId);
  return result;
}

/** Same as reconstructTableAsOf, but keyed by rowId for fast diffing/lookup. */
export function reconstructTableAsOfMap(
  db: Database.Database,
  table: string,
  cutoffTxId: number,
): Map<number, Row> {
  const rows = reconstructTableAsOf(db, table, cutoffTxId);
  const map = new Map<number, Row>();
  for (const r of rows) map.set(r.rowId, r.values);
  return map;
}
