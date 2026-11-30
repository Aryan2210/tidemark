import { QuerySyntaxError } from "./errors.js";
import type { Row, SqlValue } from "./types.js";

export type TransferFormat = "csv" | "json" | "sql";

export function isTransferFormat(v: string): v is TransferFormat {
  return v === "csv" || v === "json" || v === "sql";
}

export function toCsv(columns: string[], rows: Row[]): string {
  const escape = (v: SqlValue): string => {
    if (v === null || v === undefined) return "";
    const s = Buffer.isBuffer(v) ? v.toString("base64") : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((c) => escape(row[c] ?? null)).join(","));
  return lines.join("\n");
}

export function toJson(columns: string[], rows: Row[]): string {
  const objs = rows.map((row) => {
    const o: Record<string, string | number | null> = {};
    for (const c of columns) {
      const v = row[c] ?? null;
      o[c] = Buffer.isBuffer(v) ? v.toString("base64") : (v as string | number | null);
    }
    return o;
  });
  return JSON.stringify(objs, null, 2);
}

export function toSqlInserts(table: string, columns: string[], rows: Row[]): string {
  const literal = (v: SqlValue): string => {
    if (v === null || v === undefined) return "NULL";
    if (Buffer.isBuffer(v)) return `X'${v.toString("hex")}'`;
    if (typeof v === "number" || typeof v === "bigint") return String(v);
    return `'${String(v).replace(/'/g, "''")}'`;
  };
  const colList = columns.map((c) => `"${c}"`).join(", ");
  return rows
    .map(
      (row) =>
        `INSERT INTO "${table}" (${colList}) VALUES (${columns.map((c) => literal(row[c] ?? null)).join(", ")});`,
    )
    .join("\n");
}

/** Minimal RFC-4180-ish CSV parser matching what toCsv() produces (quoted fields, "" escapes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const header = rows[0] as string[];
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

export function parseJsonRows(text: string): Record<string, unknown>[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    throw new QuerySyntaxError("Expected a JSON array of row objects for import.");
  }
  return parsed as Record<string, unknown>[];
}
