import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { openTempDb } from "./helpers.js";
import type { TidemarkDatabase } from "../../src/core/index.js";

describe("time travel: AS OF / DIFF / ROLLBACK", () => {
  let db: TidemarkDatabase;
  let cleanup: () => void;

  beforeEach(() => {
    ({ db, cleanup } = openTempDb());
    db.query("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, age INTEGER)");
    db.query("INSERT INTO users (id, name, age) VALUES (1, 'Ada', 30)"); // v1
    db.query("INSERT INTO users (id, name, age) VALUES (2, 'Grace', 40)"); // v2
    db.query("UPDATE users SET age = 31 WHERE id = 1"); // v3
    db.query("SNAPSHOT users AS 'after-birthday'");
    db.query("UPDATE users SET age = 99 WHERE id = 1"); // v5 (v4 is the snapshot's own tx)
  });
  afterEach(() => cleanup());

  it("AS OF a version id reconstructs the table at that point", () => {
    const rows = db.query("SELECT * FROM users AS OF 'v1'").rows;
    expect(rows).toEqual([{ id: 1, name: "Ada", age: 30 }]);
  });

  it("AS OF a snapshot tag reconstructs the table at that tag's time", () => {
    const rows = db.query("SELECT * FROM users AS OF 'after-birthday' ORDER BY id").rows;
    expect(rows).toEqual([
      { id: 1, name: "Ada", age: 31 },
      { id: 2, name: "Grace", age: 40 },
    ]);
  });

  it("AS OF NOW reflects the live table", () => {
    const rows = db.query("SELECT * FROM users AS OF NOW WHERE id = 1").rows;
    expect(rows).toEqual([{ id: 1, name: "Ada", age: 99 }]);
  });

  it("AS OF composes with WHERE/ORDER BY in the rest of the SELECT", () => {
    const rows = db.query("SELECT name FROM users AS OF 'after-birthday' WHERE age > 35").rows;
    expect(rows).toEqual([{ name: "Grace" }]);
  });

  it("supports an unresolvable time expression with a helpful error", () => {
    expect(() => db.query("SELECT * FROM users AS OF 'not-a-real-tag-or-date'")).toThrow(/couldn't resolve/i);
  });

  it("DIFF reports added, removed, and modified rows between two points", () => {
    const result = db.query("DIFF users BETWEEN 'v1' AND 'after-birthday'");
    const byChange = (result.rows as Record<string, unknown>[]).reduce<Record<string, number>>((acc, r) => {
      const key = String(r["change"]);
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    // v1 -> after-birthday: row 2 is new (3 cols added), row 1's age changed (1 col modified)
    expect(byChange["added"]).toBe(3);
    expect(byChange["modified"]).toBe(1);
    expect(byChange["removed"]).toBeUndefined();
  });

  it("DIFF against NOW picks up the latest write", () => {
    const result = db.query("DIFF users BETWEEN 'after-birthday' AND NOW");
    expect(result.rows).toEqual([
      { change: "modified", row_id: 1, column: "age", old_value: 31, new_value: 99 },
    ]);
  });

  it("ROLLBACK restores a deleted row and reverts a changed column, recorded as new history", () => {
    db.query("DELETE FROM users WHERE id = 2");
    expect(db.query("SELECT * FROM users").rows).toHaveLength(1);

    const result = db.query("ROLLBACK users TO 'after-birthday'");
    expect(result.message).toMatch(/1 inserted/);
    expect(result.message).toMatch(/updated/);

    const rows = db.query("SELECT * FROM users ORDER BY id").rows;
    expect(rows).toEqual([
      { id: 1, name: "Ada", age: 31 },
      { id: 2, name: "Grace", age: 40 },
    ]);

    // the rollback itself must be new history, not a rewrite — the bad age=99 write still exists
    const stillThere = db.raw
      .prepare(
        `SELECT 1 FROM __tidemark_history WHERE row_id = 1 AND column_name = 'age' AND new_value LIKE '%99%'`,
      )
      .get();
    expect(stillThere).toBeTruthy();
  });

  it("whole-database ROLLBACK (no table) reverts every user table", () => {
    db.query("CREATE TABLE tags (id INTEGER PRIMARY KEY, label TEXT)");
    db.query("INSERT INTO tags (id, label) VALUES (1, 'vip')");
    const result = db.query("ROLLBACK TO 'after-birthday'");
    expect(result.message).toMatch(/table/);
    // tags row was inserted after the snapshot, so a full-db rollback removes it
    expect(db.query("SELECT * FROM tags").rows).toHaveLength(0);
    expect(db.query("SELECT age FROM users WHERE id = 1").rows).toEqual([{ age: 31 }]);
  });
});
