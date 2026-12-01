import type { SqlValue } from "./types.js";

/**
 * __tidemark_history.old_value/new_value are stored as TEXT so one column can hold any
 * SQLite type. We encode with a small type tag so decoding round-trips exactly —
 * otherwise `5` (number) and `"5"` (string) would be indistinguishable on the way back.
 */
type Encoded =
  | { t: "s"; v: string }
  | { t: "n"; v: number }
  | { t: "b"; v: string } // bigint, stored as its decimal string
  | { t: "blob"; v: string } // Buffer, base64
  | { t: "bool"; v: boolean };

export function encodeValue(value: SqlValue): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return JSON.stringify({ t: "s", v: value } satisfies Encoded);
  if (typeof value === "number") return JSON.stringify({ t: "n", v: value } satisfies Encoded);
  if (typeof value === "bigint") return JSON.stringify({ t: "b", v: value.toString() } satisfies Encoded);
  if (Buffer.isBuffer(value))
    return JSON.stringify({ t: "blob", v: value.toString("base64") } satisfies Encoded);
  throw new TypeError(`Cannot encode value of type ${typeof value} for history storage`);
}

export function decodeValue(encoded: string | null): SqlValue {
  if (encoded === null || encoded === undefined) return null;
  const parsed = JSON.parse(encoded) as Encoded;
  switch (parsed.t) {
    case "s":
      return parsed.v;
    case "n":
      return parsed.v;
    case "b":
      return BigInt(parsed.v);
    case "blob":
      return Buffer.from(parsed.v, "base64");
    case "bool":
      return parsed.v ? 1 : 0;
    default:
      return null;
  }
}

/** Human-readable rendering for CLI/UI display — not used for round-tripping. */
export function displayValue(value: SqlValue): string {
  if (value === null || value === undefined) return "NULL";
  if (Buffer.isBuffer(value)) return `<blob ${value.length}b>`;
  return String(value);
}
