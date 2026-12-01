import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { openTempDb } from "./helpers.js";
import type { TidemarkDatabase } from "../../src/core/index.js";

describe("HISTORY / BLAME / SNAPSHOT", () => {
  let db: TidemarkDatabase;
  let cleanup: () => void;

  beforeEach(() => {
    ({ db, cleanup } = openTempDb());
    db.query("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, age INTEGER)");
    db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30)");
    db.query("UPDATE users SET age = 31 WHERE id = 1");
    db.query("UPDATE users SET age = 99 WHERE id = 1");
  });
  afterEach(() => cleanup());

  it("HISTORY WHERE returns every change for matching rows, oldest first", () => {
    const result = db.query("HISTORY users WHERE id = 1");
    const ops = (result.rows as Record<string, unknown>[]).map((r) => r["op"]);
    expect(ops).toEqual(["INSERT", "INSERT", "INSERT", "UPDATE", "UPDATE"]);
    const ages = (result.rows as Record<string, unknown>[])
      .filter((r) => r["column"] === "age")
      .map((r) => r["new_value"]);
    expect(ages).toEqual([30, 31, 99]);
  });

  it("HISTORY with no WHERE covers the whole table", () => {
    db.query("INSERT INTO users (id, name, age) VALUES (2, 'Grace', 40)");
    const result = db.query("HISTORY users");
    const rowIds = new Set((result.rows as Record<string, unknown>[]).map((r) => r["row_id"]));
    expect(rowIds).toEqual(new Set([1, 2]));
  });

  it("BLAME attributes each current cell to its most recent writer", () => {
    const result = db.query("BLAME users WHERE id = 1");
    const byColumn = Object.fromEntries(
      (result.rows as Record<string, unknown>[]).map((r) => [r["column"], r]),
    );
    expect(byColumn["age"]?.["current_value"]).toBe(99);
    expect(byColumn["age"]?.["previous_value"]).toBe(31);
    expect(byColumn["age"]?.["op"]).toBe("UPDATE");
    expect(byColumn["name"]?.["current_value"]).toBe("Ada");
    expect(byColumn["name"]?.["previous_value"]).toBeNull();
    expect(byColumn["name"]?.["op"]).toBe("INSERT");
  });

  it("BLAME picks the true latest write even when two writes share a millisecond timestamp", () => {
    // Simulates a timestamp collision directly against __tidemark_history, since real writes
    // in this environment are fast enough that two UPDATEs can land in the same millisecond.
    db.raw
      .prepare(
        `INSERT INTO __tidemark_tx (changed_at, changed_by, label) VALUES ('2026-01-01T00:00:00.000Z', 'tester', NULL)`,
      )
      .run();
    const maxTx = db.raw.prepare(`SELECT MAX(tx_id) AS id FROM __tidemark_tx`).get() as { id: number };
    const collidedTxId = maxTx.id;
    db.raw
      .prepare(
        `INSERT INTO __tidemark_history (tx_id, table_name, row_id, column_name, old_value, new_value, op, changed_by, changed_at)
         VALUES (?, 'users', 1, 'age', '{"t":"n","v":99}', '{"t":"n","v":123}', 'UPDATE', 'racer', '2026-01-01T00:00:00.000Z')`,
      )
      .run(collidedTxId);
    const result = db.query("BLAME users WHERE id = 1");
    const age = (result.rows as Record<string, unknown>[]).find((r) => r["column"] === "age");
    expect(age?.["current_value"]).toBe(123);
    expect(age?.["changed_by"]).toBe("racer");
  });

  it("SNAPSHOT creates a uniquely-tagged point in time; duplicate tags are rejected", () => {
    db.query("SNAPSHOT users AS 'checkpoint-1'");
    const snap = db.raw.prepare(`SELECT tag FROM __tidemark_snapshots WHERE tag = 'checkpoint-1'`).get();
    expect(snap).toBeTruthy();
    expect(() => db.query("SNAPSHOT users AS 'checkpoint-1'")).toThrow(/already exists/i);
  });

  it("whole-database SNAPSHOT (no table) is also supported", () => {
    const result = db.query("SNAPSHOT AS 'db-wide'");
    expect(result.message).toMatch(/created/i);
  });
});
