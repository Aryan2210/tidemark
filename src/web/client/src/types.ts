export type SqlValue = string | number | null | { __blob: string };

export type Row = Record<string, SqlValue>;

export interface ColumnInfo {
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
  dfltValue: unknown;
}

export interface ForeignKeyInfo {
  from: string;
  table: string;
  to: string;
}

export interface TableInfo {
  name: string;
  columns: ColumnInfo[];
  foreignKeys: ForeignKeyInfo[];
  rowCount: number;
}

export interface RowsResponse {
  columns: string[];
  rows: Row[];
  total: number;
  cutoffTxId?: number;
}

export interface TxEntry {
  tx_id: number;
  changed_at: string;
  changed_by: string;
  label: string | null;
}

export interface SnapshotEntry {
  tag: string;
  txId: number;
  changedAt: string;
  tableScope: string | null;
}

export interface TimelineResponse {
  tx: TxEntry[];
  snapshots: SnapshotEntry[];
}

export interface HistoryRecord {
  rowId: number;
  column: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  oldValue: string;
  newValue: string;
  changedBy: string;
  changedAt: string;
  txId: number;
}

export interface BlameRecord {
  rowId: number;
  column: string;
  currentValue: string;
  previousValue: string;
  changedBy: string;
  changedAt: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  txId: number;
}

export interface DiffEntry {
  change: "added" | "removed" | "modified";
  rowId: number;
  column: string;
  oldValue: string;
  newValue: string;
}

export interface QueryResponse {
  kind: "rows" | "info";
  columns: string[];
  rows: Row[];
  rowsAffected?: number;
  message?: string;
}
