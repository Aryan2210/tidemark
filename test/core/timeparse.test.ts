import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { openTempDb } from "./helpers.js";
import { resolveTimeExpression } from "../../src/core/index.js";
import type { TidemarkDatabase } from "../../src/core/index.js";

describe("resolveTimeExpression", () => {
  let db: TidemarkDatabase;
  let cleanup: () => void;

  beforeEach(() => {
    ({ db, cleanup } = openTempDb());
  });
  afterEach(() => cleanup());

  it("resolves NOW to the current time", () => {
    const before = Date.now();
    const { cutoff } = resolveTimeExpression(db.raw, "NOW");
    expect(new Date(cutoff).getTime()).toBeGreaterThanOrEqual(before);
  });

  it("resolves an ISO date literal", () => {
    const { cutoff } = resolveTimeExpression(db.raw, "'2026-07-01'");
    expect(cutoff.startsWith("2026-07-01")).toBe(true);
  });

  it("resolves a natural-language relative phrase via chrono-node", () => {
    const { cutoff, resolvedFrom } = resolveTimeExpression(db.raw, "'3 days ago'");
    const days = (Date.now() - new Date(cutoff).getTime()) / (1000 * 60 * 60 * 24);
    expect(days).toBeGreaterThan(2.9);
    expect(days).toBeLessThan(3.1);
    expect(resolvedFrom).toContain("3 days ago");
  });

  it("resolves a snapshot tag", () => {
    db.query("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    db.query("SNAPSHOT AS 'my-tag'");
    const { cutoff, resolvedFrom } = resolveTimeExpression(db.raw, "'my-tag'");
    expect(cutoff).toBeTruthy();
    expect(resolvedFrom).toContain("my-tag");
  });

  it("resolves a version id (v<n> or bare integer) to that transaction's timestamp", () => {
    db.query("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    db.query("INSERT INTO t (id) VALUES (1)");
    const byV = resolveTimeExpression(db.raw, "v1");
    const byBare = resolveTimeExpression(db.raw, "1");
    expect(byV.cutoff).toBe(byBare.cutoff);
  });

  it("throws a helpful error for an unresolvable expression", () => {
    expect(() => resolveTimeExpression(db.raw, "definitely not a time")).toThrow(/couldn't resolve/i);
  });

  it("throws for a version id that doesn't exist", () => {
    expect(() => resolveTimeExpression(db.raw, "v999")).toThrow(/no version v999/i);
  });
});
