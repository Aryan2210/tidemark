import type {
  BlameRecord,
  DiffEntry,
  HistoryRecord,
  QueryResponse,
  RowsResponse,
  SnapshotEntry,
  TableInfo,
  TimelineResponse,
} from "./types";

class ApiError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: res.statusText }))) as { error?: string };
    throw new ApiError(body.error ?? `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface Meta {
  name: string;
  dbFile: string;
  demo: boolean;
  version: string;
  resetMinutes?: number;
}

export const api = {
  meta: () => request<Meta>("/meta"),

  resetDemo: () => request<{ ok: true }>("/demo/reset", { method: "POST" }),

  listTables: () => request<{ tables: TableInfo[] }>("/tables"),

  getRows: (table: string, opts: { limit?: number; offset?: number; asOfTx?: number } = {}) => {
    const params = new URLSearchParams();
    if (opts.limit !== undefined) params.set("limit", String(opts.limit));
    if (opts.offset !== undefined) params.set("offset", String(opts.offset));
    if (opts.asOfTx !== undefined) params.set("asOfTx", String(opts.asOfTx));
    return request<RowsResponse>(`/tables/${encodeURIComponent(table)}/rows?${params}`);
  },

  insertRow: (table: string, values: Record<string, unknown>) =>
    request<{ ok: true }>(`/tables/${encodeURIComponent(table)}/rows`, {
      method: "POST",
      body: JSON.stringify(values),
    }),

  updateCell: (table: string, rowId: number, column: string, value: unknown) =>
    request<{ ok: true }>(`/tables/${encodeURIComponent(table)}/rows/${rowId}`, {
      method: "PATCH",
      body: JSON.stringify({ column, value }),
    }),

  deleteRow: (table: string, rowId: number) =>
    request<{ ok: true }>(`/tables/${encodeURIComponent(table)}/rows/${rowId}`, { method: "DELETE" }),

  getHistory: (table: string, where?: string) => {
    const params = new URLSearchParams();
    if (where) params.set("where", where);
    return request<{ records: HistoryRecord[] }>(`/tables/${encodeURIComponent(table)}/history?${params}`);
  },

  getBlame: (table: string, where?: string) => {
    const params = new URLSearchParams();
    if (where) params.set("where", where);
    return request<{ records: BlameRecord[] }>(`/tables/${encodeURIComponent(table)}/blame?${params}`);
  },

  getDiff: (table: string, from: string, to: string) => {
    const params = new URLSearchParams({ from, to });
    return request<{ entries: DiffEntry[] }>(`/tables/${encodeURIComponent(table)}/diff?${params}`);
  },

  getTimeline: () => request<TimelineResponse>("/timeline"),

  getSnapshots: () => request<{ snapshots: SnapshotEntry[] }>("/snapshots"),

  createSnapshot: (tag: string, table?: string | null) =>
    request<{ ok: true }>("/snapshots", { method: "POST", body: JSON.stringify({ tag, table }) }),

  rollback: (to: string, table?: string) =>
    request<{ tables: number; inserted: number; updated: number; deleted: number }>("/rollback", {
      method: "POST",
      body: JSON.stringify({ to, table }),
    }),

  runQuery: (sql: string) => request<QueryResponse>("/query", { method: "POST", body: JSON.stringify({ sql }) }),

  exportUrl: (table: string, format: string, asOfTx?: number) => {
    const params = new URLSearchParams({ format });
    if (asOfTx !== undefined) params.set("asOfTx", String(asOfTx));
    return `/api/tables/${encodeURIComponent(table)}/export?${params}`;
  },

  importRows: (table: string, format: string, content: string) =>
    request<{ inserted: number }>(`/tables/${encodeURIComponent(table)}/import`, {
      method: "POST",
      body: JSON.stringify({ format, content }),
    }),
};

export function displayCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && v !== null && "__blob" in v) return `<blob>`;
  return String(v);
}
