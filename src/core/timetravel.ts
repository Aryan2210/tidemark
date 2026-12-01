import type Database from "better-sqlite3";
import { valuesEqual } from "./compare.js";
import { UnknownTableError } from "./errors.js";
import { reconstructTableAsOf, reconstructTableAsOfMap } from "./reconstruct.js";
import { quoteIdent } from "./sqlshape.js";
import type { VersionedStore } from "./storage.js";
import type { Row, SqlValue } from "./types.js";

let tempCounter = 0;

/**
 * Materializes `table` as it existed at `cutoffTxId` into a fresh TEMP table and returns its
 * name, so the rest of an AS OF query (WHERE/JOIN/ORDER BY/aggregates/...) can run as plain
 * SQL against it. Caller is responsible for DROPping it (see dropTempTable) once done.
 */
export function materializeAsOf(db: Database.Database, table: string, cutoffTxId: number): string {
  const cols = db.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all() as {
    name: string;
    type: string;
  }[];
  if (cols.length === 0) throw new UnknownTableError(table);

  const tempName = `__tidemark_asof_${Date.now()}_${tempCounter++}`;
  const colDefs = cols.map((c) => `${quoteIdent(c.name)} ${c.type || "BLOB"}`).join(", ");
  db.exec(`CREATE TEMP TABLE ${quoteIdent(tempName)} (${colDefs})`);

  const rows = reconstructTableAsOf(db, table, cutoffTxId);
  if (rows.length > 0) {
    const colNames = cols.map((c) => c.name);
    const insertStmt = db.prepare(
      `INSERT INTO ${quoteIdent(tempName)} (${colNames.map(quoteIdent).join(", ")})
       VALUES (${colNames.map(() => "?").join(", ")})`,
    );
    const insertMany = db.transaction((list: typeof rows) => {
      for (const r of list) insertStmt.run(...colNames.map((c) => r.values[c] ?? null));
    });
    insertMany(rows);
  }
  return tempName;
}

export function dropTempTable(db: Database.Database, tempName: string): void {
  db.exec(`DROP TABLE IF EXISTS ${quoteIdent(tempName)}`);
}

export type DiffChange = "added" | "removed" | "modified";

export interface DiffEntry {
  change: DiffChange;
  rowId: number;
  column: string;
  oldValue: SqlValue;
  newValue: SqlValue;
}

export function diffTable(
  db: Database.Database,
  table: string,
  fromCutoffTxId: number,
  toCutoffTxId: number,
): DiffEntry[] {
  const before = reconstructTableAsOfMap(db, table, fromCutoffTxId);
  const after = reconstructTableAsOfMap(db, table, toCutoffTxId);
  const results: DiffEntry[] = [];
  const allRowIds = new Set<number>([...before.keys(), ...after.keys()]);

  for (const rowId of allRowIds) {
    const b = before.get(rowId);
    const a = after.get(rowId);
    if (!b && a) {
      for (const [column, newValue] of Object.entries(a)) {
        results.push({ change: "added", rowId, column, oldValue: null, newValue });
      }
    } else if (b && !a) {
      for (const [column, oldValue] of Object.entries(b)) {
        results.push({ change: "removed", rowId, column, oldValue, newValue: null });
      }
    } else if (b && a) {
      const columns = new Set([...Object.keys(b), ...Object.keys(a)]);
      for (const column of columns) {
        const oldValue = b[column] ?? null;
        const newValue = a[column] ?? null;
        if (!valuesEqual(oldValue, newValue)) {
          results.push({ change: "modified", rowId, column, oldValue, newValue });
        }
      }
    }
  }

  results.sort((x, y) => x.rowId - y.rowId || x.column.localeCompare(y.column));
  return results;
}

export interface RollbackPlan {
  inserts: { rowId: number; values: Row }[];
  updates: { rowId: number; before: Row; after: Row }[];
  deletes: { rowId: number; before: Row }[];
}

const ROWID_ALIAS = "__tidemark_rowid";

export function planRollback(db: Database.Database, table: string, cutoffTxId: number): RollbackPlan {
  const target = reconstructTableAsOfMap(db, table, cutoffTxId);
  const liveRows = db.prepare(`SELECT rowid AS ${ROWID_ALIAS}, * FROM ${quoteIdent(table)}`).all() as Row[];

  const liveMap = new Map<number, Row>();
  for (const r of liveRows) {
    const { [ROWID_ALIAS]: rowIdVal, ...rest } = r;
    liveMap.set(Number(rowIdVal), rest);
  }

  const plan: RollbackPlan = { inserts: [], updates: [], deletes: [] };

  for (const [rowId, targetValues] of target) {
    const live = liveMap.get(rowId);
    if (!live) {
      plan.inserts.push({ rowId, values: targetValues });
    } else {
      plan.updates.push({ rowId, before: live, after: targetValues });
    }
  }
  for (const [rowId, liveValues] of liveMap) {
    if (!target.has(rowId)) plan.deletes.push({ rowId, before: liveValues });
  }

  return plan;
}

export interface RollbackSummary {
  inserted: number;
  updated: number;
  deleted: number;
}

/** Applies a rollback plan as new, fully-versioned writes — the undone state becomes new history, nothing is erased. */
export function applyRollback(store: VersionedStore, table: string, plan: RollbackPlan): RollbackSummary {
  const db = store.raw;
  const run = db.transaction(() => {
    for (const ins of plan.inserts) store.insertRow(table, ins.values, "rollback");
    // updateRowByRowId is a no-op (no history write) for rows with no actual column
    // differences, so this count is "rows compared," not strictly "rows changed."
    for (const upd of plan.updates)
      store.updateRowByRowId(table, upd.rowId, upd.before, upd.after, "rollback");
    for (const del of plan.deletes) store.deleteRowByRowId(table, del.rowId, del.before, "rollback");
  });
  run();
  return { inserted: plan.inserts.length, updated: plan.updates.length, deleted: plan.deletes.length };
}
