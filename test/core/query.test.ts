import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { openTempDb } from "./helpers.js";
import type { TidemarkDatabase } from "../../src/core/index.js";

describe("QueryEngine grammar dispatch", () => {
  let db: TidemarkDatabase;
  let cleanup: () => void;

  beforeEach(() => {
    ({ db, cleanup } = openTempDb());
  });
  afterEach(() => cleanup());

  it("passes ordinary SQL straight through", () => {
    db.query("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)");
    db.query("INSERT INTO t (id, v) VALUES (1, 'a')");
    const result = db.query("SELECT * FROM t");
    expect(result.kind).toBe("rows");
    expect(result.rows).toEqual([{ id: 1, v: "a" }]);
  });

  it("supports PRAGMA passthrough", () => {
    db.query("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    const result = db.query("PRAGMA table_info(t)");
    expect(result.kind).toBe("rows");
    expect(result.rows.length).toBeGreaterThan(0);
  });

  it("blocks CREATE TABLE on a reserved name", () => {
    expect(() => db.query("CREATE TABLE __tidemark_fake (x INTEGER)")).toThrow(/reserved/i);
  });

  it("rejects an unrecognized statement with a clear error", () => {
    expect(() => db.query("VACUUM INTO 'x'")).toThrow(/unrecognized statement/i);
  });

  it("rejects a malformed HISTORY statement", () => {
    db.query("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    expect(() => db.query("HISTORY t garbage")).toThrow();
  });

  it("rejects DIFF with a missing table", () => {
    expect(() => db.query("DIFF nope BETWEEN 'v1' AND NOW")).toThrow(/no table named/i);
  });

  it("empty input is a harmless no-op", () => {
    const result = db.query("   ");
    expect(result.kind).toBe("info");
    expect(result.rows).toEqual([]);
  });
});
