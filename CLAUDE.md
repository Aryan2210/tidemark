# CLAUDE.md

Persistent context for the coding agent working on this repository. This file is not user-facing — it exists so any agent (or human) picking this project up mid-build has the same mental model without re-deriving it.

## Mission

Stratum is an embedded, single-file database that makes version history a zero-config default instead of something teams bolt on after a compliance review or a bad migration. It wraps SQLite (via `better-sqlite3`) with a write-interception layer that transparently versions every `INSERT`/`UPDATE`/`DELETE`, plus a small set of SQL-adjacent time-travel verbs (`AS OF`, `DIFF`, `HISTORY`, `BLAME`, `SNAPSHOT`, `ROLLBACK`) and a CLI + local web UI for querying it. One file on disk, no server required for local use — the same install experience as SQLite or DuckDB, with git-like memory of the past built in.

## Tech stack and why

- **Node.js + TypeScript (strict mode)** — the CLI, versioning engine, and web server are all one language; strict mode catches the class of bug (nullable row values, mismatched column types) that a schema-flexible embedded DB is most exposed to.
- **better-sqlite3** — synchronous, in-process SQLite bindings. We build the novel layer (versioning, query grammar, UI) on top of a battle-tested storage engine rather than writing our own WAL/B-tree. This mirrors how Litestream, LiteFS, and Turso all extend SQLite instead of reinventing it. Synchronous API also makes the write-interception layer trivial to reason about — no async races between a row write and its history write.
- **commander** — CLI argument parsing and subcommands (`init`, `shell`, `query`, `serve`, `snapshot`, `rollback`, `diff`, `blame`, `export`).
- **chrono-node** — natural-language date parsing for `AS OF 'yesterday'` / `'3 days ago'` / `'last Monday'`. Not hand-rolled regex — real NL date parsing is a solved problem and hand-rolling it is a correctness trap.
- **express** — local web UI server (`stratum serve`). Fastify was the other option; express was chosen for ecosystem familiarity and because `stratum serve` is not a high-throughput production server — it's a local admin console.
- **Plain React + Vite** (in `src/web/client`) — no heavy framework needed for a table browser, SQL editor, and time-machine scrubber. Vite gives fast local dev and a static build that `stratum serve` serves directly.
- **chalk + cli-table3** — REPL/CLI output formatting, in the spirit of DuckDB's clean dot-command output.
- **vitest** — test runner. Chosen over jest for native ESM/TS support with no transpilation config.

## Folder structure

```
db/
  src/
    core/               # the versioning engine — storage.ts, history.ts, timetravel.ts, query.ts, timeparse.ts
    cli/                # commander-based CLI: index.ts + commands/*.ts (init, shell, query, serve, snapshot, rollback, diff, blame, export)
    web/
      server/           # express app + REST API that the web UI and CLI's `serve` command both use
      client/           # separate package.json — React + Vite frontend, its own build step (npm run build:client)
  bin/
    stratum.js          # npm bin entrypoint, shells out to dist/cli/index.js
  test/
    core/               # unit tests for the versioning engine
    cli/                # CLI integration tests
  dist/                 # build output (gitignored)
  scripts/              # install script, release helpers
```

`src/web/client` has its own `package.json` because it's a genuinely separate build pipeline (Vite bundling React/JSX into static assets) from the Node/TS backend — not a stylistic split. It's wired in as an npm workspace so `npm install` at the root still installs everything in one pass.

## The core invariant

**All reads and writes to user tables must go through the versioning layer in `src/core/`. Application code (CLI commands, the web API) must never run raw `INSERT`/`UPDATE`/`DELETE`/`DROP` against user tables directly via `better-sqlite3` — always through the `VersionedStore` (or equivalent) in `src/core/storage.ts`.**

This is not a style preference — it is a correctness bug if violated. The entire product (`AS OF`, `DIFF`, `HISTORY`, `BLAME`, `ROLLBACK`) depends on every mutation being captured in `__stratum_history`. A single raw write bypasses that and silently corrupts the row's history from that point forward, with no way to detect it after the fact. If you find yourself reaching for `db.prepare("UPDATE ...")` on a user table anywhere outside `src/core/`, stop and route it through the store instead.

Internal `__stratum_*` tables (history, snapshots, metadata) are the one exception — those are managed directly by `src/core/`, by construction.

## Non-goals

Stratum is an embedded, single-node tool in the SQLite/DuckDB category. Explicitly out of scope:

- Not a distributed database — no replication, no consensus, no multi-node anything.
- Not built for multi-terabyte scale — it's bounded by what SQLite comfortably handles on one machine.
- Not trying to replace Postgres for high-throughput OLTP — the versioning layer adds write overhead by design (every write also writes history rows); that trade is the point, not an oversight.
- Not a hosted product in v1 — no managed service, no browser playground (that's a flagged roadmap item, not a v1 promise).

## Dev commands

```
npm install         # installs root + src/web/client workspace
npm run dev          # tsx watch on the CLI entrypoint
npm test             # vitest run (unit + integration)
npm run build        # builds server (tsc) + client (vite build)
npm run typecheck     # tsc --noEmit
npm run lint          # eslint over src + test
npm run format         # prettier --write
npm link              # build + npm link, for local `stratum` command testing
```

## Coding conventions

- TypeScript strict mode is non-negotiable (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` all on in `tsconfig.json`). Don't weaken it to make a type error go away — fix the type.
- ESLint + Prettier for lint/format; run `npm run lint` and `npm run format` before considering a unit of work done.
- Commit style: short imperative subject line (`Add BLAME query grammar`, not `Added` or `Adding`), body explains why when it's not obvious from the diff.
- Prefer explicit, narrow types over `any`. `better-sqlite3` row results are `unknown`/loosely typed at the boundary — narrow them immediately in `src/core/`, don't let untyped rows leak into CLI/UI code.
- No dead scaffolding: don't leave TODO-only stub functions committed. If a phase isn't built yet, it isn't referenced yet either.

## Process

Decisions, assumptions, and deviations from the original build prompt are logged in **AUDIT.md** (append-only, timestamped) after every meaningful unit of work. Live build progress is tracked in **STATUS.md**, grouped by phase, updated at the same cadence. Read both before resuming work on this project — they answer "what happened and why" and "what state is this actually in" respectively, without needing to re-read the whole diff history.
