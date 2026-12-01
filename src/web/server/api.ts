import { Router, type Request, type Response, type NextFunction } from "express";
import {
  TidemarkError,
  applyRollback,
  createSnapshot,
  diffTable,
  displayValue,
  getBlame,
  getHistory,
  listSnapshots,
  listUserTables,
  planRollback,
  reconstructTableAsOf,
  requireTable,
  resolveRowIdsFromWhere,
  resolveTimeExpression,
} from "../../core/index.js";
import type { TidemarkDatabase } from "../../core/index.js";
import { isTransferFormat, parseCsv, parseJsonRows, toCsv, toJson, toSqlInserts } from "../../core/transfer.js";
import type { Row } from "../../core/types.js";

const TIDEMARK_VERSION = "0.2.0";

type Handler = (req: Request, res: Response) => void;

/** Wraps a handler so TidemarkError becomes a clean 4xx JSON body instead of an unhandled throw. */
function safe(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      handler(req, res);
    } catch (err) {
      if (err instanceof TidemarkError) {
        res.status(400).json({ error: err.message });
      } else {
        next(err);
      }
    }
  };
}

interface ColumnInfo {
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
  dfltValue: unknown;
}

interface ForeignKeyInfo {
  from: string;
  table: string;
  to: string;
}

function getColumns(db: TidemarkDatabase, table: string): ColumnInfo[] {
  const rows = db.raw.prepare(`PRAGMA table_info("${table}")`).all() as {
    name: string;
    type: string;
    notnull: number;
    pk: number;
    dflt_value: unknown;
  }[];
  return rows.map((r) => ({
    name: r.name,
    type: r.type,
    notnull: r.notnull === 1,
    pk: r.pk > 0,
    dfltValue: r.dflt_value,
  }));
}

function getForeignKeys(db: TidemarkDatabase, table: string): ForeignKeyInfo[] {
  const rows = db.raw.prepare(`PRAGMA foreign_key_list("${table}")`).all() as {
    from: string;
    table: string;
    to: string;
  }[];
  return rows.map((r) => ({ from: r.from, table: r.table, to: r.to }));
}

/** JSON-safe row: Buffers become base64 strings, bigint becomes string (JSON has no bigint). */
function toJsonRow(row: Row): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (Buffer.isBuffer(v)) out[k] = { __blob: v.toString("base64") };
    else if (typeof v === "bigint") out[k] = v.toString();
    else out[k] = v;
  }
  return out;
}

export interface ApiOptions {
  /** File name shown in the UI header. */
  dbFile: string;
  /** Hosted public sandbox (see demo.ts): the UI shows a banner and a reset button. */
  demo?: boolean;
  resetMinutes?: number;
}

export function buildApiRouter(db: TidemarkDatabase, options: ApiOptions = { dbFile: "database.tide" }): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  router.get("/meta", (_req, res) => {
    res.json({
      name: "Tidemark",
      version: TIDEMARK_VERSION,
      dbFile: options.dbFile,
      demo: options.demo ?? false,
      resetMinutes: options.resetMinutes,
    });
  });

  router.get(
    "/tables",
    safe((_req, res) => {
      const tables = listUserTables(db.raw).map((name) => ({
        name,
        columns: getColumns(db, name),
        foreignKeys: getForeignKeys(db, name),
        rowCount: (db.raw.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n,
      }));
      res.json({ tables });
    }),
  );

  router.get(
    "/tables/:table/rows",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const limit = Math.min(Number(req.query["limit"] ?? 100), 1000);
      const offset = Math.max(Number(req.query["offset"] ?? 0), 0);
      const asOfTx = req.query["asOfTx"];
      const asOf = req.query["asOf"];

      if (asOfTx !== undefined || asOf !== undefined) {
        const cutoffTxId =
          asOfTx !== undefined ? Number(asOfTx) : resolveTimeExpression(db.raw, String(asOf)).cutoffTxId;
        const all = reconstructTableAsOf(db.raw, table, cutoffTxId);
        const page = all.slice(offset, offset + limit);
        res.json({
          columns: getColumns(db, table).map((c) => c.name),
          rows: page.map((r) => toJsonRow(r.values)),
          total: all.length,
          cutoffTxId,
        });
        return;
      }

      const total = (db.raw.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
      const rows = db.raw
        .prepare(`SELECT rowid AS __row_id, * FROM "${table}" LIMIT ? OFFSET ?`)
        .all(limit, offset) as Row[];
      res.json({
        columns: getColumns(db, table).map((c) => c.name),
        rows: rows.map(toJsonRow),
        total,
      });
    }),
  );

  router.post(
    "/tables/:table/rows",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const values = req.body as Row;
      db.store.insertRow(table, values, "web-insert");
      res.status(201).json({ ok: true });
    }),
  );

  router.patch(
    "/tables/:table/rows/:rowId",
    safe((req, res) => {
      const table = req.params["table"] as string;
      const rowId = Number(req.params["rowId"]);
      requireTable(db.raw, table);
      const { column, value } = req.body as { column: string; value: unknown };
      const before = db.raw.prepare(`SELECT * FROM "${table}" WHERE rowid = ?`).get(rowId) as
        | Row
        | undefined;
      if (!before) {
        res.status(404).json({ error: `No row with rowid ${rowId} in "${table}".` });
        return;
      }
      db.store.updateRowByRowId(table, rowId, before, { ...before, [column]: value } as Row, "web-edit");
      res.json({ ok: true });
    }),
  );

  router.delete(
    "/tables/:table/rows/:rowId",
    safe((req, res) => {
      const table = req.params["table"] as string;
      const rowId = Number(req.params["rowId"]);
      requireTable(db.raw, table);
      const before = db.raw.prepare(`SELECT * FROM "${table}" WHERE rowid = ?`).get(rowId) as
        | Row
        | undefined;
      if (!before) {
        res.status(404).json({ error: `No row with rowid ${rowId} in "${table}".` });
        return;
      }
      db.store.deleteRowByRowId(table, rowId, before, "web-delete");
      res.json({ ok: true });
    }),
  );

  router.get(
    "/tables/:table/history",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const where = req.query["where"] ? String(req.query["where"]) : null;
      const rowIds = resolveRowIdsFromWhere(db.raw, table, where);
      const records = getHistory(db.raw, table, rowIds);
      res.json({
        records: records.map((r) => ({
          ...r,
          oldValue: displayValue(r.oldValue),
          newValue: displayValue(r.newValue),
        })),
      });
    }),
  );

  router.get(
    "/tables/:table/blame",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const where = req.query["where"] ? String(req.query["where"]) : null;
      const rowIds = resolveRowIdsFromWhere(db.raw, table, where);
      const records = getBlame(db.raw, table, rowIds);
      res.json({
        records: records.map((r) => ({
          ...r,
          currentValue: displayValue(r.currentValue),
          previousValue: displayValue(r.previousValue),
        })),
      });
    }),
  );

  router.get(
    "/tables/:table/diff",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const from = resolveTimeExpression(db.raw, String(req.query["from"])).cutoffTxId;
      const to = resolveTimeExpression(db.raw, String(req.query["to"])).cutoffTxId;
      const entries = diffTable(db.raw, table, from, to);
      res.json({
        entries: entries.map((e) => ({
          ...e,
          oldValue: displayValue(e.oldValue),
          newValue: displayValue(e.newValue),
        })),
      });
    }),
  );

  router.get(
    "/timeline",
    safe((_req, res) => {
      const tx = db.raw
        .prepare(`SELECT tx_id, changed_at, changed_by, label FROM __tidemark_tx ORDER BY tx_id ASC`)
        .all();
      const snapshots = listSnapshots(db.raw);
      res.json({ tx, snapshots });
    }),
  );

  router.get(
    "/snapshots",
    safe((_req, res) => {
      res.json({ snapshots: listSnapshots(db.raw) });
    }),
  );

  router.post(
    "/snapshots",
    safe((req, res) => {
      const { tag, table } = req.body as { tag: string; table?: string | null };
      createSnapshot(db.raw, tag, table ?? null);
      res.status(201).json({ ok: true });
    }),
  );

  router.post(
    "/rollback",
    safe((req, res) => {
      const { table, to } = req.body as { table?: string; to: string };
      const cutoffTxId = resolveTimeExpression(db.raw, to).cutoffTxId;
      const tables = table ? [table] : listUserTables(db.raw);
      if (table) requireTable(db.raw, table);
      let inserted = 0,
        updated = 0,
        deleted = 0;
      for (const t of tables) {
        const plan = planRollback(db.raw, t, cutoffTxId);
        const summary = applyRollback(db.store, t, plan);
        inserted += summary.inserted;
        updated += summary.updated;
        deleted += summary.deleted;
      }
      res.json({ tables: tables.length, inserted, updated, deleted });
    }),
  );

  router.get(
    "/tables/:table/export",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const formatParam = String(req.query["format"] ?? "csv").toLowerCase();
      if (!isTransferFormat(formatParam)) {
        res.status(400).json({ error: `--format must be one of csv, json, sql (got "${formatParam}").` });
        return;
      }
      const columns = getColumns(db, table).map((c) => c.name);
      const asOf = req.query["asOf"] ?? req.query["asOfTx"];
      const rows =
        asOf !== undefined
          ? reconstructTableAsOf(
              db.raw,
              table,
              req.query["asOfTx"] !== undefined
                ? Number(req.query["asOfTx"])
                : resolveTimeExpression(db.raw, String(req.query["asOf"])).cutoffTxId,
            ).map((r) => r.values)
          : (db.raw.prepare(`SELECT * FROM "${table}"`).all() as Row[]);

      const body =
        formatParam === "csv"
          ? toCsv(columns, rows)
          : formatParam === "json"
            ? toJson(columns, rows)
            : toSqlInserts(table, columns, rows);
      const ext = formatParam === "sql" ? "sql" : formatParam;
      res.setHeader("Content-Disposition", `attachment; filename="${table}.${ext}"`);
      res.type(formatParam === "json" ? "application/json" : "text/plain").send(body);
    }),
  );

  router.post(
    "/tables/:table/import",
    safe((req, res) => {
      const table = req.params["table"] as string;
      requireTable(db.raw, table);
      const { format, content } = req.body as { format: string; content: string };
      if (!isTransferFormat(format)) {
        res.status(400).json({ error: `format must be one of csv, json, sql (got "${format}").` });
        return;
      }

      let inserted = 0;
      const run = db.raw.transaction(() => {
        if (format === "sql") {
          for (const stmt of content.split(";")) {
            if (stmt.trim().length === 0) continue;
            db.query(stmt.trim() + ";");
            inserted++;
          }
        } else {
          const records = format === "csv" ? parseCsv(content) : parseJsonRows(content);
          for (const record of records) {
            db.store.insertRow(table, record as Row, "web-import");
            inserted++;
          }
        }
      });
      run();
      res.status(201).json({ inserted });
    }),
  );

  router.post(
    "/query",
    safe((req, res) => {
      const { sql } = req.body as { sql: string };
      const result = db.query(sql);
      res.json({
        kind: result.kind,
        columns: result.columns,
        rows: result.rows.map(toJsonRow),
        rowsAffected: result.rowsAffected,
        message: result.message,
      });
    }),
  );

  return router;
}
