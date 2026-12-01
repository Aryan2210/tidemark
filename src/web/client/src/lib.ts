import type { Row } from "./types";
import { displayCell } from "./api";

export function rowsToCsv(columns: string[], rows: Row[]): string {
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [columns.map(esc).join(","), ...rows.map((r) => columns.map((c) => esc(displayCell(r[c]))).join(","))].join(
    "\n",
  );
}

export function rowsToJson(columns: string[], rows: Row[]): string {
  return JSON.stringify(
    rows.map((r) => Object.fromEntries(columns.map((c) => [c, r[c] ?? null]))),
    null,
    2,
  );
}

export interface HistoryEntry {
  id: string;
  sql: string;
  at: string;
  ok: boolean;
  summary: string;
}

export interface SavedQuery {
  id: string;
  name: string;
  sql: string;
  at: string;
}

export const uid = () => Math.random().toString(36).slice(2, 10);
