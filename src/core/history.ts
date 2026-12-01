import type Database from "better-sqlite3";
import { currentActor, nowIso } from "./db.js";
import { QuerySyntaxError, TidemarkError, UnknownTableError } from "./errors.js";
import { decodeValue } from "./serialize.js";
import { quoteIdent } from "./sqlshape.js";
import type { ChangeOp, SqlValue } from "./types.js";

/** Resolves a `WHERE <cond>` clause (against the *live* table) to matching rowids. */
export function resolveRowIdsFromWhere(
  db: Database.Database,
  table: string,
  whereClause: string | null,
): number[] {
  const sql =
    `SELECT rowid AS __tidemark_rowid FROM ${quoteIdent(table)}` +
    (whereClause ? ` WHERE ${whereClause}` : "");
  const rows = db.prepare(sql).all() as { __tidemark_rowid: number }[];
  return rows.map((r) => Number(r.__tidemark_rowid));
}

export interface HistoryRecord {
  rowId: number;
  column: string;
  op: ChangeOp;
  oldValue: SqlValue;
  newValue: SqlValue;
  changedBy: string;
  changedAt: string;
  txId: number;
}

export function getHistory(db: Database.Database, table: string, rowIds: number[]): HistoryRecord[] {
  if (rowIds.length === 0) return [];
  const placeholders = rowIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT row_id, column_name, op, old_value, new_value, changed_by, changed_at, tx_id
       FROM __tidemark_history
       WHERE table_name = ? AND row_id IN (${placeholders})
       ORDER BY changed_at ASC, id ASC`,
    )
    .all(table, ...rowIds) as {
    row_id: number;
    column_name: string;
    op: ChangeOp;
    old_value: string | null;
    new_value: string | null;
    changed_by: string;
    changed_at: string;
    tx_id: number;
  }[];

  return rows.map((r) => ({
    rowId: r.row_id,
    column: r.column_name,
    op: r.op,
    oldValue: decodeValue(r.old_value),
    newValue: decodeValue(r.new_value),
    changedBy: r.changed_by,
    changedAt: r.changed_at,
    txId: r.tx_id,
  }));
}

export interface BlameRecord {
  rowId: number;
  column: string;
  currentValue: SqlValue;
  previousValue: SqlValue;
  changedBy: string;
  changedAt: string;
  op: ChangeOp;
  txId: number;
}

/**
 * For each (rowId, column), attributes the *current* value to whoever last wrote it — git
 * blame, for cells. "Latest" is picked by MAX(id) (the history table's own monotonic auto-
 * increment key), not MAX(changed_at): two writes can land in the same millisecond under
 * back-to-back scripted writes, and a timestamp tie-break could pick either one arbitrarily
 * (or return both, since the join column wouldn't be unique).
 */
export function getBlame(db: Database.Database, table: string, rowIds: number[]): BlameRecord[] {
  if (rowIds.length === 0) return [];
  const placeholders = rowIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT h.row_id, h.column_name, h.old_value, h.new_value, h.changed_by, h.changed_at, h.op, h.tx_id
       FROM __tidemark_history h
       INNER JOIN (
         SELECT row_id, column_name, MAX(id) AS max_id
         FROM __tidemark_history
         WHERE table_name = ? AND row_id IN (${placeholders})
         GROUP BY row_id, column_name
       ) latest
         ON h.id = latest.max_id
       WHERE h.table_name = ?
       ORDER BY h.row_id ASC, h.column_name ASC`,
    )
    .all(table, ...rowIds, table) as {
    row_id: number;
    column_name: string;
    old_value: string | null;
    new_value: string | null;
    changed_by: string;
    changed_at: string;
    op: ChangeOp;
    tx_id: number;
  }[];

  return rows.map((r) => ({
    rowId: r.row_id,
    column: r.column_name,
    currentValue: decodeValue(r.new_value),
    previousValue: decodeValue(r.old_value),
    changedBy: r.changed_by,
    changedAt: r.changed_at,
    op: r.op,
    txId: r.tx_id,
  }));
}

export function createSnapshot(db: Database.Database, tag: string, tableScope: string | null = null): void {
  const existing = db.prepare(`SELECT 1 FROM __tidemark_snapshots WHERE tag = ?`).get(tag);
  if (existing) {
    throw new TidemarkError(`A snapshot tagged "${tag}" already exists. Snapshot tags must be unique.`);
  }
  const changedAt = nowIso();
  const actor = currentActor();
  const txId = db
    .prepare(`INSERT INTO __tidemark_tx (changed_at, changed_by, label) VALUES (?, ?, ?)`)
    .run(changedAt, actor, `snapshot:${tag}`).lastInsertRowid;
  db.prepare(`INSERT INTO __tidemark_snapshots (tag, tx_id, changed_at, table_scope) VALUES (?, ?, ?, ?)`).run(
    tag,
    Number(txId),
    changedAt,
    tableScope,
  );
}

export function listSnapshots(db: Database.Database): {
  tag: string;
  txId: number;
  changedAt: string;
  tableScope: string | null;
}[] {
  const rows = db
    .prepare(`SELECT tag, tx_id, changed_at, table_scope FROM __tidemark_snapshots ORDER BY changed_at DESC`)
    .all() as { tag: string; tx_id: number; changed_at: string; table_scope: string | null }[];
  return rows.map((r) => ({ tag: r.tag, txId: r.tx_id, changedAt: r.changed_at, tableScope: r.table_scope }));
}

export function assertTableWhereIsValid(where: string | null): void {
  if (where !== null && where.trim().length === 0) {
    throw new QuerySyntaxError(`WHERE clause cannot be empty.`);
  }
}

export function requireTable(db: Database.Database, table: string): void {
  const row = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table);
  if (!row) throw new UnknownTableError(table);
}
