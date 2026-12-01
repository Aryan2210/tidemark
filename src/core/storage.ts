import type Database from "better-sqlite3";
import { currentActor, isReservedTable, nowIso, tableExists } from "./db.js";
import { valuesEqual } from "./compare.js";
import { ReservedTableError, UnknownTableError } from "./errors.js";
import { encodeValue } from "./serialize.js";
import {
  extractDeleteShape,
  extractInsertTable,
  extractUpdateShape,
  quoteIdent,
  stripTrailingSemicolon,
} from "./sqlshape.js";
import type { ChangeOp, QueryResult, Row, SqlValue } from "./types.js";

const ROWID_ALIAS = "__tidemark_rowid";

function guardWritable(db: Database.Database, table: string): void {
  if (isReservedTable(table)) throw new ReservedTableError(table);
  if (!tableExists(db, table)) throw new UnknownTableError(table);
}

/**
 * The write-interception layer. Every INSERT/UPDATE/DELETE against a user table must go
 * through here — see "Core invariant" in CONTRIBUTING.md. Reads (plain SELECT) don't need
 * interception and can go straight to better-sqlite3.
 */
export class VersionedStore {
  private readonly insertHistoryStmt: Database.Statement;

  constructor(private readonly db: Database.Database) {
    this.insertHistoryStmt = db.prepare(
      `INSERT INTO __tidemark_history
         (tx_id, table_name, row_id, column_name, old_value, new_value, op, changed_by, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
  }

  private createTx(changedAt: string, actor: string, label: string | null = null): number {
    const info = this.db
      .prepare(`INSERT INTO __tidemark_tx (changed_at, changed_by, label) VALUES (?, ?, ?)`)
      .run(changedAt, actor, label);
    return Number(info.lastInsertRowid);
  }

  private writeHistory(
    txId: number,
    table: string,
    rowId: number,
    column: string,
    oldValue: SqlValue,
    newValue: SqlValue,
    op: ChangeOp,
    actor: string,
    changedAt: string,
  ): void {
    this.insertHistoryStmt.run(
      txId,
      table,
      rowId,
      column,
      encodeValue(oldValue),
      encodeValue(newValue),
      op,
      actor,
      changedAt,
    );
  }

  insert(sql: string): QueryResult {
    const table = extractInsertTable(sql);
    guardWritable(this.db, table);
    const returningSql = `${stripTrailingSemicolon(sql)} RETURNING rowid AS ${ROWID_ALIAS}, *`;

    const affected = this.db.transaction(() => {
      const changedAt = nowIso();
      const actor = currentActor();
      const insertedRows = this.db.prepare(returningSql).all() as Row[];
      if (insertedRows.length === 0) return 0;
      const txId = this.createTx(changedAt, actor);
      for (const row of insertedRows) {
        const rowId = Number(row[ROWID_ALIAS]);
        for (const [col, val] of Object.entries(row)) {
          if (col === ROWID_ALIAS) continue;
          this.writeHistory(txId, table, rowId, col, null, val, "INSERT", actor, changedAt);
        }
      }
      return insertedRows.length;
    })();

    return {
      kind: "info",
      columns: [],
      rows: [],
      rowsAffected: affected,
      message: `${affected} row${affected === 1 ? "" : "s"} inserted`,
    };
  }

  update(sql: string): QueryResult {
    const { table, whereClause } = extractUpdateShape(sql);
    guardWritable(this.db, table);
    const beforeSql =
      `SELECT rowid AS ${ROWID_ALIAS}, * FROM ${quoteIdent(table)}` +
      (whereClause ? ` WHERE ${whereClause}` : "");
    const returningSql = `${stripTrailingSemicolon(sql)} RETURNING rowid AS ${ROWID_ALIAS}, *`;

    const affected = this.db.transaction(() => {
      const changedAt = nowIso();
      const actor = currentActor();
      const beforeRows = this.db.prepare(beforeSql).all() as Row[];
      const beforeByRowId = new Map<number, Row>();
      for (const r of beforeRows) beforeByRowId.set(Number(r[ROWID_ALIAS]), r);

      const afterRows = this.db.prepare(returningSql).all() as Row[];
      if (afterRows.length === 0) return 0;

      const txId = this.createTx(changedAt, actor);
      for (const after of afterRows) {
        const rowId = Number(after[ROWID_ALIAS]);
        const before = beforeByRowId.get(rowId);
        for (const [col, newVal] of Object.entries(after)) {
          if (col === ROWID_ALIAS) continue;
          const oldVal = before ? (before[col] ?? null) : null;
          if (!valuesEqual(oldVal, newVal)) {
            this.writeHistory(txId, table, rowId, col, oldVal, newVal, "UPDATE", actor, changedAt);
          }
        }
      }
      return afterRows.length;
    })();

    return {
      kind: "info",
      columns: [],
      rows: [],
      rowsAffected: affected,
      message: `${affected} row${affected === 1 ? "" : "s"} updated`,
    };
  }

  delete(sql: string): QueryResult {
    // extractDeleteShape validates statement shape and gives us the table name;
    // WHERE itself is evaluated by SQLite via the RETURNING statement below, not by us.
    const { table } = extractDeleteShape(sql);
    guardWritable(this.db, table);
    const returningSql = `${stripTrailingSemicolon(sql)} RETURNING rowid AS ${ROWID_ALIAS}, *`;

    const affected = this.db.transaction(() => {
      const changedAt = nowIso();
      const actor = currentActor();
      const deletedRows = this.db.prepare(returningSql).all() as Row[];
      if (deletedRows.length === 0) return 0;
      const txId = this.createTx(changedAt, actor);
      for (const row of deletedRows) {
        const rowId = Number(row[ROWID_ALIAS]);
        for (const [col, val] of Object.entries(row)) {
          if (col === ROWID_ALIAS) continue;
          this.writeHistory(txId, table, rowId, col, val, null, "DELETE", actor, changedAt);
        }
      }
      return deletedRows.length;
    })();

    return {
      kind: "info",
      columns: [],
      rows: [],
      rowsAffected: affected,
      message: `${affected} row${affected === 1 ? "" : "s"} deleted`,
    };
  }

  /**
   * The three primitives ROLLBACK is built from (src/core/timetravel.ts computes the plan —
   * which rows to insert/update/delete — and calls these so every step is still fully
   * versioned, i.e. a rollback is new history, not a history rewrite).
   */
  insertRow(table: string, values: Row, label = "edit"): void {
    guardWritable(this.db, table);
    const columns = Object.keys(values);
    const colList = columns.map(quoteIdent).join(", ");
    const placeholders = columns.map(() => "?").join(", ");
    const sql = `INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${placeholders}) RETURNING rowid AS ${ROWID_ALIAS}, *`;

    this.db.transaction(() => {
      const changedAt = nowIso();
      const actor = currentActor();
      const after = this.db.prepare(sql).get(...Object.values(values)) as Row;
      const rowId = Number(after[ROWID_ALIAS]);
      const txId = this.createTx(changedAt, actor, label);
      for (const [col, val] of Object.entries(after)) {
        if (col === ROWID_ALIAS) continue;
        this.writeHistory(txId, table, rowId, col, null, val, "INSERT", actor, changedAt);
      }
    })();
  }

  updateRowByRowId(table: string, rowId: number, before: Row, after: Row, label = "edit"): void {
    guardWritable(this.db, table);
    const changedCols = Object.keys(after).filter((c) => !valuesEqual(before[c] ?? null, after[c] ?? null));
    if (changedCols.length === 0) return;
    const setClause = changedCols.map((c) => `${quoteIdent(c)} = ?`).join(", ");
    const sql = `UPDATE ${quoteIdent(table)} SET ${setClause} WHERE rowid = ?`;

    this.db.transaction(() => {
      const changedAt = nowIso();
      const actor = currentActor();
      this.db.prepare(sql).run(...changedCols.map((c) => after[c] ?? null), rowId);
      const txId = this.createTx(changedAt, actor, label);
      for (const col of changedCols) {
        this.writeHistory(
          txId,
          table,
          rowId,
          col,
          before[col] ?? null,
          after[col] ?? null,
          "UPDATE",
          actor,
          changedAt,
        );
      }
    })();
  }

  deleteRowByRowId(table: string, rowId: number, beforeValues: Row, label = "edit"): void {
    guardWritable(this.db, table);
    this.db.transaction(() => {
      const changedAt = nowIso();
      const actor = currentActor();
      const info = this.db.prepare(`DELETE FROM ${quoteIdent(table)} WHERE rowid = ?`).run(rowId);
      if (info.changes === 0) return;
      const txId = this.createTx(changedAt, actor, label);
      for (const [col, val] of Object.entries(beforeValues)) {
        if (col === ROWID_ALIAS) continue;
        this.writeHistory(txId, table, rowId, col, val, null, "DELETE", actor, changedAt);
      }
    })();
  }

  get raw(): Database.Database {
    return this.db;
  }
}
