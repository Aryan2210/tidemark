# Contributing to Tidemark

Issues and pull requests are welcome.

## The core invariant

**Every write to a user table must go through the versioning layer in `src/core/`.** CLI commands and the web API never run raw `INSERT` / `UPDATE` / `DELETE` / `DROP` against user tables with `better-sqlite3` directly. They always go through the `VersionedStore` in `src/core/storage.ts`.

This is a correctness rule, not a style preference. `AS OF`, `DIFF`, `HISTORY`, `BLAME` and `ROLLBACK` all depend on every mutation being captured in `__tidemark_history`. A single raw write silently corrupts that row's history from then on. The internal `__tidemark_*` tables (history, transactions, snapshots, metadata) are the one exception: `src/core/` manages them directly.

## Non-goals

Tidemark is an embedded, single-node tool in the SQLite/DuckDB category. It is deliberately **not**:

- a distributed database (no replication, no consensus, no multi-node anything);
- built for multi-terabyte data (it is bounded by what SQLite handles comfortably on one machine);
- a replacement for Postgres in high-throughput OLTP. Every write also writes history rows, and that overhead is the point.

## Project layout

```
src/
  core/        versioning engine: storage, history, time travel, query grammar, time parsing
  cli/         commander-based CLI (init, shell, query, serve, snapshot, rollback, diff, blame, export)
  web/
    server/    Express app + REST API used by the web UI
    client/    React + Vite web UI (its own npm workspace)
api/           Vercel entry point for the hosted demo
test/core/     unit tests for the engine
```

## Development

```bash
npm install          # root + web client workspace
npm run dev          # watch the CLI entry point
npm test             # vitest
npm run build        # server (tsc) + client (vite)
npm run lint && npm run typecheck
```

## Conventions

- TypeScript strict mode stays on (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). Fix the type rather than loosening the config.
- Narrow loosely typed SQLite rows inside `src/core/`; don't let untyped rows leak into the CLI or UI.
- Commit subjects are short and imperative (`Add BLAME query grammar`).
- Keep PRs scoped to one behaviour change.
