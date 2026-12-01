import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express, { type Express } from "express";
import { TidemarkDatabase, createSnapshot } from "../../core/index.js";
import { buildApiRouter } from "./api.js";

/**
 * Hosted demo mode: a public, throwaway sandbox of the web UI.
 *
 * The database lives in the OS temp dir, is re-created from the scripted story below on cold
 * start, whenever someone presses "Reset demo", and automatically once it is older than
 * RESET_MINUTES. Nothing here is used by the CLI or by `tidemark serve`.
 */

export const DEMO_RESET_MINUTES = 30;
const DEMO_DB_PATH = path.join(os.tmpdir(), "tidemark-demo.tide");

/** Statements a stranger on the internet shouldn't be able to run against the demo host. */
const BLOCKED_IN_DEMO = /\b(ATTACH|DETACH|VACUUM|load_extension|PRAGMA)\b/i;

type Step = { as: string; sql: string } | { as: string; snapshot: string; table?: string };

const STORY: Step[] = [
  {
    as: "ada",
    sql: `CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT, plan TEXT, mrr INTEGER)`,
  },
  {
    as: "ada",
    sql: `CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price REAL, stock INTEGER)`,
  },
  {
    as: "ada",
    sql: `CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, product_id INTEGER, qty INTEGER, status TEXT)`,
  },
  { as: "ada", sql: `INSERT INTO customers VALUES (1, 'Acme Corp', 'billing@acme.test', 'pro', 490)` },
  { as: "ada", sql: `INSERT INTO customers VALUES (2, 'Globex', 'ap@globex.test', 'starter', 49)` },
  { as: "ada", sql: `INSERT INTO customers VALUES (3, 'Initech', 'it@initech.test', 'pro', 490)` },
  { as: "ada", sql: `INSERT INTO customers VALUES (4, 'Umbrella Labs', 'ops@umbrella.test', 'enterprise', 2400)` },
  { as: "ada", sql: `INSERT INTO customers VALUES (5, 'Hooli', 'finance@hooli.test', 'starter', 49)` },
  { as: "ada", sql: `INSERT INTO products VALUES (1, 'Starter seat', 49, 1000)` },
  { as: "ada", sql: `INSERT INTO products VALUES (2, 'Pro seat', 490, 500)` },
  { as: "ada", sql: `INSERT INTO products VALUES (3, 'Enterprise seat', 2400, 50)` },
  { as: "ada", sql: `INSERT INTO products VALUES (4, 'Audit add-on', 99, 200)` },
  { as: "grace", sql: `INSERT INTO orders VALUES (1, 1, 2, 3, 'paid')` },
  { as: "grace", sql: `INSERT INTO orders VALUES (2, 2, 1, 5, 'paid')` },
  { as: "grace", sql: `INSERT INTO orders VALUES (3, 4, 3, 1, 'pending')` },
  { as: "ada", snapshot: "launch" },
  { as: "grace", sql: `UPDATE customers SET plan = 'pro', mrr = 490 WHERE id = 2` },
  { as: "grace", sql: `UPDATE orders SET status = 'paid' WHERE id = 3` },
  { as: "linus", sql: `UPDATE products SET price = 59 WHERE id = 1` },
  { as: "linus", sql: `UPDATE products SET price = 529 WHERE id = 2` },
  { as: "grace", sql: `INSERT INTO customers VALUES (6, 'Stark Industries', 'cfo@stark.test', 'enterprise', 2400)` },
  { as: "grace", sql: `INSERT INTO orders VALUES (4, 6, 3, 2, 'paid')` },
  { as: "linus", snapshot: "q3-pricing", table: "products" },
  { as: "grace", sql: `UPDATE customers SET email = 'accounts@hooli.test' WHERE id = 5` },
  { as: "deploy-bot", sql: `UPDATE customers SET plan = 'free', mrr = 0` },
  { as: "ada", sql: `ROLLBACK customers TO 'q3-pricing'` },
  { as: "grace", sql: `DELETE FROM orders WHERE id = 2` },
  { as: "linus", sql: `UPDATE products SET stock = 180 WHERE id = 4` },
  { as: "grace", sql: `UPDATE customers SET plan = 'enterprise', mrr = 2400 WHERE id = 3` },
];

function removeDbFiles(dbPath: string): void {
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(dbPath + suffix, { force: true });
  }
}

/** Builds the demo database from scratch and spreads its history over the past three weeks. */
export function seedDemoDatabase(dbPath = DEMO_DB_PATH): void {
  removeDbFiles(dbPath);
  const db = new TidemarkDatabase(dbPath);
  const previousUser = process.env["TIDEMARK_USER"];
  try {
    for (const step of STORY) {
      process.env["TIDEMARK_USER"] = step.as;
      if ("snapshot" in step) createSnapshot(db.raw, step.snapshot, step.table ?? null);
      else db.query(step.sql);
    }

    // Writes above all happened within the same second. Re-date them so the Time Machine,
    // relative phrases ("3 days ago") and the activity feed have a believable timeline.
    // Internal __tidemark_* tables are managed directly by design (see CONTRIBUTING.md).
    const txIds = (db.raw.prepare(`SELECT tx_id FROM __tidemark_tx ORDER BY tx_id`).all() as { tx_id: number }[]).map(
      (r) => r.tx_id,
    );
    const start = Date.now() - 21 * 86_400_000;
    const end = Date.now() - 20 * 60_000;
    const step = txIds.length > 1 ? (end - start) / (txIds.length - 1) : 0;
    const redate = db.raw.transaction(() => {
      txIds.forEach((txId, i) => {
        const at = new Date(start + step * i).toISOString();
        db.raw.prepare(`UPDATE __tidemark_tx SET changed_at = ? WHERE tx_id = ?`).run(at, txId);
        db.raw.prepare(`UPDATE __tidemark_history SET changed_at = ? WHERE tx_id = ?`).run(at, txId);
        db.raw.prepare(`UPDATE __tidemark_snapshots SET changed_at = ? WHERE tx_id = ?`).run(at, txId);
      });
    });
    redate();
  } finally {
    if (previousUser === undefined) delete process.env["TIDEMARK_USER"];
    else process.env["TIDEMARK_USER"] = previousUser;
    db.close();
  }
}

let current: { db: TidemarkDatabase; createdAt: number } | null = null;

function freshDatabase(): TidemarkDatabase {
  current?.db.close();
  seedDemoDatabase(DEMO_DB_PATH);
  current = { db: new TidemarkDatabase(DEMO_DB_PATH), createdAt: Date.now() };
  return current.db;
}

function demoDatabase(): TidemarkDatabase {
  if (!current || Date.now() - current.createdAt > DEMO_RESET_MINUTES * 60_000) return freshDatabase();
  return current.db;
}

/** Express app for the hosted demo: the normal API plus reset, with risky SQL blocked. */
export function createDemoApp(): Express {
  const app = express();
  app.use(express.json({ limit: "200kb" }));
  process.env["TIDEMARK_USER"] ??= "demo-visitor";

  app.post("/api/demo/reset", (_req, res) => {
    freshDatabase();
    res.json({ ok: true });
  });

  app.post("/api/query", (req, res, next) => {
    const sql = String((req.body as { sql?: unknown }).sql ?? "");
    if (BLOCKED_IN_DEMO.test(sql)) {
      res.status(400).json({ error: "That statement is disabled in the public demo. Run Tidemark locally to use it." });
      return;
    }
    next();
  });

  // Resolve the database per request so the periodic reset applies to every endpoint.
  app.use("/api", (req, res, next) => {
    const router = buildApiRouter(demoDatabase(), {
      dbFile: "demo.tide",
      demo: true,
      resetMinutes: DEMO_RESET_MINUTES,
    });
    router(req, res, next);
  });

  return app;
}
