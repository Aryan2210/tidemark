import type Database from "better-sqlite3";
import { isReservedTable, listUserTables } from "./db.js";
import { QuerySyntaxError, ReservedTableError } from "./errors.js";
import { getBlame, getHistory, createSnapshot, requireTable, resolveRowIdsFromWhere } from "./history.js";
import {
  classifyStatement,
  extractLeadingTable,
  stripQuotes,
  unquote,
  type StatementKind,
} from "./sqlshape.js";
import type { VersionedStore } from "./storage.js";
import { resolveTimeExpression } from "./timeparse.js";
import {
  applyRollback,
  diffTable,
  dropTempTable,
  materializeAsOf,
  planRollback,
  type RollbackSummary,
} from "./timetravel.js";
import type { QueryResult, Row } from "./types.js";

const QUOTED_OR_WORD = `(?:'[^']*'|"[^"]*"|\\S+)`;
const AS_OF_RE = new RegExp(`\\bFROM\\s+([A-Za-z_][A-Za-z0-9_]*)\\s+AS\\s+OF\\s+(${QUOTED_OR_WORD})`, "i");

/**
 * Parses and executes one statement: an ordinary SQL statement, or one of Tidemark's
 * time-travel verbs (AS OF / DIFF / HISTORY / BLAME / SNAPSHOT / ROLLBACK). This is the one
 * place those verbs are recognized — everything downstream (CLI, REPL, web API) calls
 * through here so the grammar behaves identically everywhere.
 */
export class QueryEngine {
  constructor(
    private readonly db: Database.Database,
    private readonly store: VersionedStore,
  ) {}

  execute(input: string): QueryResult {
    const sql = input.trim();
    if (sql.length === 0) return { kind: "info", columns: [], rows: [], message: "" };

    const verbMatch = /^(DIFF|HISTORY|BLAME|SNAPSHOT|ROLLBACK)\b/i.exec(sql);
    if (verbMatch?.[1]) {
      const verb = verbMatch[1].toUpperCase();
      const rest = sql.slice(verbMatch[0].length);
      switch (verb) {
        case "DIFF":
          return this.runDiff(rest);
        case "HISTORY":
          return this.runHistory(rest);
        case "BLAME":
          return this.runBlame(rest);
        case "SNAPSHOT":
          return this.runSnapshot(rest);
        case "ROLLBACK":
          return this.runRollback(rest);
      }
    }

    const asOfMatch = AS_OF_RE.exec(sql);
    if (asOfMatch && classifyStatement(sql) === "SELECT") {
      return this.runAsOfSelect(sql, asOfMatch);
    }

    const kind = classifyStatement(sql);
    switch (kind) {
      case "SELECT":
        return this.runPlainSelect(sql);
      case "INSERT":
        return this.store.insert(sql);
      case "UPDATE":
        return this.store.update(sql);
      case "DELETE":
        return this.store.delete(sql);
      case "CREATE":
      case "DROP":
      case "ALTER":
        return this.runDDL(sql, kind);
      case "PRAGMA":
        return this.runPragma(sql);
      default:
        throw new QuerySyntaxError(
          `Unrecognized statement: "${sql.length > 60 ? sql.slice(0, 60) + "…" : sql}". ` +
            `Expected ordinary SQL (SELECT/INSERT/UPDATE/DELETE/CREATE/DROP/ALTER/PRAGMA) or one of ` +
            `Tidemark's verbs (AS OF / DIFF / HISTORY / BLAME / SNAPSHOT / ROLLBACK).`,
        );
    }
  }

  private runPlainSelect(sql: string): QueryResult {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all() as Row[];
    const columns = stmt.columns().map((c) => c.name);
    return { kind: "rows", columns, rows };
  }

  private runAsOfSelect(sql: string, match: RegExpExecArray): QueryResult {
    const table = match[1] as string;
    const timeExprRaw = match[2] as string;
    requireTable(this.db, table);
    const { cutoffTxId } = resolveTimeExpression(this.db, timeExprRaw);
    const tempName = materializeAsOf(this.db, table, cutoffTxId);
    try {
      const rewritten =
        sql.slice(0, match.index) + `FROM "${tempName}"` + sql.slice(match.index + match[0].length);
      const stmt = this.db.prepare(rewritten);
      const rows = stmt.all() as Row[];
      const columns = stmt.columns().map((c) => c.name);
      return { kind: "rows", columns, rows };
    } finally {
      dropTempTable(this.db, tempName);
    }
  }

  private runDDL(sql: string, kind: StatementKind): QueryResult {
    const m = new RegExp(
      `^\\s*(?:CREATE|DROP)\\s+(?:TABLE|INDEX|VIEW|TRIGGER)\\s+(?:IF\\s+(?:NOT\\s+)?EXISTS\\s+)?("[^"]+"|\`[^\`]+\`|\\[[^\\]]+\\]|[A-Za-z_][A-Za-z0-9_]*)`,
      "i",
    ).exec(sql);
    if (m?.[1]) {
      const name = stripQuotes(m[1]);
      if (isReservedTable(name)) throw new ReservedTableError(name);
    }
    this.db.exec(sql);
    return { kind: "info", columns: [], rows: [], message: `OK (${kind.toLowerCase()})` };
  }

  private runPragma(sql: string): QueryResult {
    const body = sql.replace(/^\s*PRAGMA\s+/i, "").replace(/;\s*$/, "");
    const result = this.db.pragma(body);
    if (Array.isArray(result) && result.length > 0 && typeof result[0] === "object") {
      const rows = result as Row[];
      return { kind: "rows", columns: Object.keys(rows[0] as object), rows };
    }
    return { kind: "info", columns: [], rows: [], message: "OK" };
  }

  private runDiff(rest: string): QueryResult {
    const m = new RegExp(
      `^\\s*([A-Za-z_][A-Za-z0-9_]*)\\s+BETWEEN\\s+(${QUOTED_OR_WORD})\\s+AND\\s+(${QUOTED_OR_WORD})\\s*;?\\s*$`,
      "i",
    ).exec(rest);
    if (!m?.[1] || !m[2] || !m[3]) {
      throw new QuerySyntaxError(`Expected: DIFF <table> BETWEEN <time1> AND <time2>`);
    }
    const table = m[1];
    requireTable(this.db, table);
    const from = resolveTimeExpression(this.db, m[2]).cutoffTxId;
    const to = resolveTimeExpression(this.db, m[3]).cutoffTxId;
    const entries = diffTable(this.db, table, from, to);
    const rows: Row[] = entries.map((e) => ({
      change: e.change,
      row_id: e.rowId,
      column: e.column,
      old_value: e.oldValue,
      new_value: e.newValue,
    }));
    return { kind: "rows", columns: ["change", "row_id", "column", "old_value", "new_value"], rows };
  }

  private parseWhereRemainder(remainder: string): string | null {
    const whereMatch = /^WHERE\s+([\s\S]*?)\s*;?\s*$/i.exec(remainder.trim());
    if (whereMatch?.[1]) return whereMatch[1].trim();
    if (remainder.trim().length === 0) return null;
    throw new QuerySyntaxError(`Expected WHERE <condition>, got: "${remainder.trim()}"`);
  }

  private runHistory(rest: string): QueryResult {
    const { table, remainder } = extractLeadingTable(rest);
    requireTable(this.db, table);
    const where = this.parseWhereRemainder(remainder);
    const rowIds = resolveRowIdsFromWhere(this.db, table, where);
    const records = getHistory(this.db, table, rowIds);
    const rows: Row[] = records.map((r) => ({
      row_id: r.rowId,
      column: r.column,
      op: r.op,
      old_value: r.oldValue,
      new_value: r.newValue,
      changed_by: r.changedBy,
      changed_at: r.changedAt,
      version: r.txId,
    }));
    return {
      kind: "rows",
      columns: ["row_id", "column", "op", "old_value", "new_value", "changed_by", "changed_at", "version"],
      rows,
    };
  }

  private runBlame(rest: string): QueryResult {
    const { table, remainder } = extractLeadingTable(rest);
    requireTable(this.db, table);
    const where = this.parseWhereRemainder(remainder);
    const rowIds = resolveRowIdsFromWhere(this.db, table, where);
    const records = getBlame(this.db, table, rowIds);
    const rows: Row[] = records.map((r) => ({
      row_id: r.rowId,
      column: r.column,
      current_value: r.currentValue,
      previous_value: r.previousValue,
      changed_by: r.changedBy,
      changed_at: r.changedAt,
      op: r.op,
      version: r.txId,
    }));
    return {
      kind: "rows",
      columns: [
        "row_id",
        "column",
        "current_value",
        "previous_value",
        "changed_by",
        "changed_at",
        "op",
        "version",
      ],
      rows,
    };
  }

  private runSnapshot(rest: string): QueryResult {
    const wholeDbMatch = new RegExp(`^\\s*AS\\s+(${QUOTED_OR_WORD})\\s*;?\\s*$`, "i").exec(rest);
    if (wholeDbMatch?.[1]) {
      const tag = unquote(wholeDbMatch[1]);
      createSnapshot(this.db, tag, null);
      return { kind: "info", columns: [], rows: [], message: `Snapshot "${tag}" created.` };
    }

    const { table, remainder } = extractLeadingTable(rest);
    requireTable(this.db, table);
    const m = new RegExp(`^AS\\s+(${QUOTED_OR_WORD})\\s*;?\\s*$`, "i").exec(remainder);
    if (!m?.[1]) throw new QuerySyntaxError(`Expected: SNAPSHOT [<table>] AS '<tag>'`);
    const tag = unquote(m[1]);
    createSnapshot(this.db, tag, table);
    return { kind: "info", columns: [], rows: [], message: `Snapshot "${tag}" created.` };
  }

  private runRollback(rest: string): QueryResult {
    const wholeDbMatch = new RegExp(`^\\s*TO\\s+(${QUOTED_OR_WORD})\\s*;?\\s*$`, "i").exec(rest);
    if (wholeDbMatch?.[1]) {
      const timeExpr = unquote(wholeDbMatch[1]);
      const cutoffTxId = resolveTimeExpression(this.db, timeExpr).cutoffTxId;
      const tables = listUserTables(this.db);
      const perTable: { table: string; summary: RollbackSummary }[] = [];
      for (const table of tables) {
        const plan = planRollback(this.db, table, cutoffTxId);
        perTable.push({ table, summary: applyRollback(this.store, table, plan) });
      }
      const totalInserted = perTable.reduce((n, t) => n + t.summary.inserted, 0);
      const totalUpdated = perTable.reduce((n, t) => n + t.summary.updated, 0);
      const totalDeleted = perTable.reduce((n, t) => n + t.summary.deleted, 0);
      return {
        kind: "info",
        columns: [],
        rows: [],
        message: `Rolled back ${tables.length} table(s) to ${timeExpr}: ${totalInserted} inserted, ${totalUpdated} updated, ${totalDeleted} deleted.`,
      };
    }

    const { table, remainder } = extractLeadingTable(rest);
    requireTable(this.db, table);
    const m = new RegExp(`^TO\\s+(${QUOTED_OR_WORD})\\s*;?\\s*$`, "i").exec(remainder);
    if (!m?.[1]) throw new QuerySyntaxError(`Expected: ROLLBACK [<table>] TO '<time>'`);
    const timeExpr = unquote(m[1]);
    const cutoffTxId = resolveTimeExpression(this.db, timeExpr).cutoffTxId;
    const plan = planRollback(this.db, table, cutoffTxId);
    const summary = applyRollback(this.store, table, plan);
    return {
      kind: "info",
      columns: [],
      rows: [],
      message: `Rolled back "${table}" to ${timeExpr}: ${summary.inserted} inserted, ${summary.updated} updated, ${summary.deleted} deleted.`,
    };
  }
}
