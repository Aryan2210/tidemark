import type Database from "better-sqlite3";
import { openDatabase } from "./db.js";
import { QueryEngine } from "./query.js";
import { VersionedStore } from "./storage.js";
import type { QueryResult } from "./types.js";

/** A single open Tidemark database: the SQLite handle, the write-interception layer, and the query grammar on top of it. */
export class TidemarkDatabase {
  readonly raw: Database.Database;
  readonly store: VersionedStore;
  readonly engine: QueryEngine;

  constructor(filePath: string) {
    this.raw = openDatabase(filePath);
    this.store = new VersionedStore(this.raw);
    this.engine = new QueryEngine(this.raw, this.store);
  }

  query(sql: string): QueryResult {
    return this.engine.execute(sql);
  }

  close(): void {
    this.raw.close();
  }
}

export * from "./types.js";
export * from "./errors.js";
export { resolveDbPath, listUserTables, tableExists, DB_EXTENSION, isReservedTable } from "./db.js";
export { displayValue } from "./serialize.js";
export {
  createSnapshot,
  getBlame,
  getHistory,
  listSnapshots,
  requireTable,
  resolveRowIdsFromWhere,
  type BlameRecord,
  type HistoryRecord,
} from "./history.js";
export { reconstructTableAsOf, type ReconstructedRow } from "./reconstruct.js";
export { resolveTimeExpression } from "./timeparse.js";
export {
  applyRollback,
  diffTable,
  planRollback,
  type DiffEntry,
  type RollbackPlan,
  type RollbackSummary,
} from "./timetravel.js";
export { VersionedStore } from "./storage.js";
