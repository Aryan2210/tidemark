import Database from "better-sqlite3";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

export const RESERVED_TABLE_PREFIX = "__tidemark_";

export const RESERVED_TABLES = [
  "__tidemark_history",
  "__tidemark_tx",
  "__tidemark_snapshots",
  "__tidemark_meta",
] as const;

/** Extension used for Tidemark database files, mirroring SQLite/DuckDB's own-extension convention. */
export const DB_EXTENSION = ".tide";

export function resolveDbPath(nameOrPath: string): string {
  if (nameOrPath.endsWith(DB_EXTENSION)) return path.resolve(nameOrPath);
  return path.resolve(`${nameOrPath}${DB_EXTENSION}`);
}

export function currentActor(): string {
  return process.env["TIDEMARK_USER"] ?? os.userInfo().username ?? "unknown";
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Path to the better-sqlite3 native addon when running inside a pkg-packaged single-
 * executable binary (see scripts/build-binary.mjs). Bundling flattens better-sqlite3's own
 * JS wrapper out of its original location, breaking the __dirname-relative lookup it
 * normally uses to find its compiled .node file — so the packaged binary ships that file as
 * a sidecar next to the executable, and we point better-sqlite3 at it directly via the
 * `nativeBinding` constructor option it exposes for exactly this bundler scenario. `null`
 * in every other context (normal source/dist run), where better-sqlite3's own lookup works.
 */
function nativeBindingPath(): string | undefined {
  if (!(process as unknown as { pkg?: unknown }).pkg) return undefined;
  return path.join(path.dirname(process.execPath), "better_sqlite3.node");
}

/** Opens (or creates) a Tidemark database file and ensures internal bookkeeping tables exist. */
export function openDatabase(filePath: string): Database.Database {
  const isNew = !fs.existsSync(filePath);
  const nativeBinding = nativeBindingPath();
  const db = nativeBinding ? new Database(filePath, { nativeBinding }) : new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  bootstrap(db);
  if (isNew) {
    db.prepare(
      `INSERT INTO __tidemark_meta (key, value) VALUES ('created_at', ?), ('tidemark_version', '0.1.0')`,
    ).run(nowIso());
  }
  return db;
}

function bootstrap(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS __tidemark_meta (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS __tidemark_tx (
      tx_id      INTEGER PRIMARY KEY AUTOINCREMENT,
      changed_at TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      label      TEXT
    );

    CREATE TABLE IF NOT EXISTS __tidemark_history (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_id       INTEGER NOT NULL REFERENCES __tidemark_tx(tx_id),
      table_name  TEXT NOT NULL,
      row_id      INTEGER NOT NULL,
      column_name TEXT NOT NULL,
      old_value   TEXT,
      new_value   TEXT,
      op          TEXT NOT NULL CHECK (op IN ('INSERT','UPDATE','DELETE')),
      changed_by  TEXT NOT NULL,
      changed_at  TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_history_table_row
      ON __tidemark_history (table_name, row_id, changed_at);

    CREATE INDEX IF NOT EXISTS idx_history_table_time
      ON __tidemark_history (table_name, changed_at);

    CREATE TABLE IF NOT EXISTS __tidemark_snapshots (
      tag         TEXT PRIMARY KEY,
      tx_id       INTEGER NOT NULL,
      changed_at  TEXT NOT NULL,
      table_scope TEXT
    );
  `);
}

export function isReservedTable(name: string): boolean {
  return name.toLowerCase().startsWith(RESERVED_TABLE_PREFIX);
}

/** Lists user-created tables (excludes __tidemark_* internals and sqlite_* system tables). */
export function listUserTables(db: Database.Database): string[] {
  const rows = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table'
         AND name NOT LIKE 'sqlite_%'
         AND name NOT LIKE '${RESERVED_TABLE_PREFIX}%'
       ORDER BY name`,
    )
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

export function tableExists(db: Database.Database, table: string): boolean {
  const row = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table);
  return row !== undefined;
}
