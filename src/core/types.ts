/** A single SQLite column value as returned/accepted by better-sqlite3. */
export type SqlValue = string | number | bigint | Buffer | null;

/** A row keyed by column name. */
export type Row = Record<string, SqlValue>;

export type ChangeOp = "INSERT" | "UPDATE" | "DELETE";

/** One denormalized entry in __tidemark_history: a single column's change. */
export interface HistoryEntry {
  id: number;
  txId: number;
  tableName: string;
  rowId: number;
  columnName: string;
  oldValue: SqlValue;
  newValue: SqlValue;
  op: ChangeOp;
  changedBy: string;
  changedAt: string;
}

export interface SnapshotRecord {
  tag: string;
  txId: number;
  changedAt: string;
  tableScope: string | null;
}

/** Uniform shape every query path (plain SQL or a Tidemark verb) resolves to. */
export interface QueryResult {
  kind: "rows" | "info";
  columns: string[];
  rows: Row[];
  rowsAffected?: number;
  message?: string;
}

export interface TimeResolution {
  /** The authoritative cutoff: the highest __tidemark_tx id included, inclusive. */
  cutoffTxId: number;
  /** ISO-8601 timestamp for human-readable display/echo only — not used for filtering. */
  cutoff: string;
  /** Human-readable description of how the expression was resolved, for error messages/echo. */
  resolvedFrom: string;
}
