import type { SqlValue } from "./types.js";

/** True if two SQLite values are the same, treating bigint/number of equal magnitude as equal. */
export function valuesEqual(a: SqlValue, b: SqlValue): boolean {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (Buffer.isBuffer(a) && Buffer.isBuffer(b)) return a.equals(b);
  if ((typeof a === "bigint" || typeof a === "number") && (typeof b === "bigint" || typeof b === "number")) {
    return a.toString() === b.toString();
  }
  return false;
}
