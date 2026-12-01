import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { openTempDb } from "./helpers.js";
import type { TidemarkDatabase } from "../../src/core/index.js";

describe("VersionedStore (write interception)", () => {
  let db: TidemarkDatabase;
  let cleanup: () => void;

  beforeEach(() => {
    ({ db, cleanup } = openTempDb());
    db.query("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, age INTEGER)");
  });
  afterEach(() => cleanup());

  it("records one history row per column on INSERT", () => {
    db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30)");
    const history = db.raw
      .prepare(
        `SELECT column_name, old_value, new_value, op FROM __tidemark_history WHERE row_id = 1 ORDER BY id`,
      )
      .all() as { column_name: string; old_value: string | null; new_value: string | null; op: string }[];
    expect(history).toHaveLength(3);
    expect(history.every((h) => h.op === "INSERT")).toBe(true);
    expect(history.every((h) => h.old_value === null)).toBe(true);
    expect(history.map((h) => h.column_name).sort()).toEqual(["age", "id", "name"]);
  });

  it("handles multi-row INSERT ... VALUES (...), (...)", () => {
    const result = db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30), (2, 'Grace', 40)");
    expect(result.rowsAffected).toBe(2);
    const rows = db.query("SELECT * FROM users ORDER BY id").rows;
    expect(rows).toEqual([
      { id: 1, name: "Ada", age: 30 },
      { id: 2, name: "Grace", age: 40 },
    ]);
  });

  it("only records history for columns that actually changed on UPDATE", () => {
    db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30)");
    db.query("UPDATE users SET age = 31 WHERE id = 1");
    const updates = db.raw
      .prepare(
        `SELECT column_name, old_value, new_value FROM __tidemark_history WHERE row_id = 1 AND op = 'UPDATE'`,
      )
      .all() as { column_name: string }[];
    expect(updates).toHaveLength(1);
    expect(updates[0]?.column_name).toBe("age");
  });

  it("UPDATE with no matching rows is a no-op (no new tx, no history)", () => {
    db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30)");
    const before = db.raw.prepare(`SELECT COUNT(*) AS n FROM __tidemark_history`).get() as { n: number };
    db.query("UPDATE users SET age = 99 WHERE id = 999");
    const after = db.raw.prepare(`SELECT COUNT(*) AS n FROM __tidemark_history`).get() as { n: number };
    expect(after.n).toBe(before.n);
  });

  it("records old values (not NULL) for every column on DELETE", () => {
    db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30)");
    db.query("DELETE FROM users WHERE id = 1");
    const rows = db.query("SELECT * FROM users").rows;
    expect(rows).toHaveLength(0);
    const deletes = db.raw
      .prepare(
        `SELECT column_name, old_value, new_value FROM __tidemark_history WHERE row_id = 1 AND op = 'DELETE'`,
      )
      .all() as { column_name: string; old_value: string | null; new_value: string | null }[];
    expect(deletes).toHaveLength(3);
    expect(deletes.every((d) => d.new_value === null)).toBe(true);
    expect(deletes.every((d) => d.old_value !== null)).toBe(true);
  });

  it("rejects direct writes to reserved __tidemark_ tables", () => {
    expect(() => db.query("INSERT INTO __tidemark_history (id) VALUES (1)")).toThrow(/reserved/i);
    expect(() => db.query("CREATE TABLE __tidemark_evil (x INTEGER)")).toThrow(/reserved/i);
  });

  it("round-trips string, integer, float, null, and blob values through AS OF reconstruction", () => {
    db.query("CREATE TABLE blobs (id INTEGER PRIMARY KEY, data BLOB, price REAL, note TEXT)");
    db.query("INSERT INTO blobs (id, data, price, note) VALUES (2, X'6869', 3.14, NULL)");
    const live = db.query("SELECT * FROM blobs WHERE id = 2").rows[0] as Record<string, unknown>;
    expect(live["price"]).toBe(3.14);
    expect(live["note"]).toBeNull();
    expect(Buffer.isBuffer(live["data"])).toBe(true);

    const reconstructed = db.query("SELECT * FROM blobs AS OF 'v1' WHERE id = 2").rows[0] as Record<
      string,
      unknown
    >;
    expect(reconstructed["price"]).toBe(3.14);
    expect(reconstructed["note"]).toBeNull();
    expect(Buffer.isBuffer(reconstructed["data"])).toBe(true);
    expect((reconstructed["data"] as Buffer).toString()).toBe("hi");
  });
});
