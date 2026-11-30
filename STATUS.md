# STATUS.md

Live progress tracker. Answers "what state is this actually in?" without reading the code. Updated after every meaningful unit of work.

**Last updated:** 2026-08-03 18:35 UTC

## Released

- **npm:** [`stratum-db@0.1.0`](https://www.npmjs.com/package/stratum-db) is live. `npm install -g stratum-db` verified against the real public registry.
- **GitHub release `v0.1.0`:** [in progress](https://github.com/prakriti31/stratum/actions/runs/30840240049) — `macos-arm64` and `linux-x64` binaries built successfully; `macos-x64` was stuck in GitHub's runner queue for 20+ minutes (their infrastructure, not this project) and may still be finishing. `publish-npm` CI job will succeed once that clears (secret is set) but is redundant now that npm was published manually — see AUDIT.md for why.
- ⚠️ **Action needed:** the first `NPM_TOKEN` pasted into chat during setup authenticated successfully (`npm whoami` worked) even though it lacked publish rights, so npm considers it a live, valid credential. It should be revoked from npmjs.com → Access Tokens. Not done here — revoking someone's credentials is their call, not something to automate on their behalf.

## Phase 0 — Scaffolding

- [done] Repo structure (`src/core`, `src/cli`, `src/web/server`, `src/web/client`, `bin`, `test`, `scripts`, `docs`)
- [done] `package.json`, `tsconfig.json` (strict mode), `.gitignore`, `LICENSE` (MIT), `.eslintrc.cjs`, `.prettierrc.json`
- [done] Name verified unclaimed on npm (`stratum-db`)
- [done] Four root docs: README.md, CLAUDE.md, AUDIT.md, STATUS.md
- [done] CLI skeleton wired up with commander (all 9 subcommands are real, not stubs — see Phase 1/2)
- [done] `better-sqlite3` wired up (upgraded to v13.x for Node 26 compatibility — see AUDIT.md)
- [done] `npm install` verified to succeed cleanly

## Phase 1 — Versioning core

- [done] Write-interception layer (`src/core/storage.ts`) — all INSERT/UPDATE/DELETE routed through it via `RETURNING`
- [done] Internal `__stratum_history` / `__stratum_tx` / `__stratum_snapshots` / `__stratum_meta` tables + bootstrap
- [done] `AS OF` (exact timestamp, relative phrase, snapshot tag, version id, `NOW`) — materializes a temp table
- [done] `DIFF ... BETWEEN ... AND ...` — row-level added/removed/modified
- [done] `HISTORY ... WHERE ...`
- [done] `BLAME ... WHERE ...`
- [done] `SNAPSHOT [table] AS '...'` (table-scoped tag or whole-db)
- [done] `ROLLBACK [table] TO '...'` (single table or whole-db) — applied as new versioned writes, not a history rewrite
- [done] Unit tests for all of the above — 36 tests / 5 files, all passing (`npm test`)
- [done] `npm run typecheck`, `npm run build`, `npm run lint` all clean

## Phase 2 — CLI polish

- [done] REPL (`stratum shell`) with persistent history file (`~/.stratum_history`), keyword+table tab-completion, dot-commands (`.tables`, `.schema`, `.snapshots`, `.help`, `.exit`)
- [done] Natural-language time parsing via chrono-node wired into `AS OF` / `DIFF` / `ROLLBACK`
- [done] Helpful, DuckDB-quality error messages — `StratumError` subtypes with human phrasing (unrecognized statement now suggests valid forms)
- [done] `--help` output polish — every subcommand now has a worked example via `addHelpText`, plus the top-level examples block

## Phase 3 — Web UI

- [done] Express API (`src/web/server/api.ts`) — tables/schema/row-counts, paginated rows (live and AS-OF), inline cell PATCH, row insert/delete, HISTORY, BLAME, DIFF, timeline, snapshots, rollback, ad-hoc query, CSV/JSON/SQL export & import
- [done] React + Vite client (`src/web/client`) — sidebar table browser, data grid with double-click inline editing
- [done] SQL editor — example queries, keyword/table-name autocomplete suggestions, results grid
- [done] Schema view — per-table column list with types, PK marker, FK references
- [done] CSV/JSON/SQL export (download links per format) & import (file picker, CSV/JSON/SQL)
- [done] Time Machine scrubber + play button + snapshot tick marks on the timeline
- [done] Diff view — pick two time points (free text: ISO/relative/tag/version, with autocomplete), color-coded added/removed/modified rows
- [done] Blame popover on cell click — current value, previous value, changed by/at, operation, version
- [done] Verified end-to-end in a real headless browser (Playwright, installed ad hoc — not a project dependency): navigation, data grid, SQL editor, schema view, Time Machine scrub in both directions, Blame popover, Diff run — zero console/page errors
- [done] Found and fixed a real React key/reconciliation bug during that verification (stale duplicate row after scrubbing Time Machine back to Live) — see AUDIT.md for root cause

## Phase 4 — Packaging

- [done] npm publish config verified (`files`, `bin`, `exports`, `main`/`types` — added the missing `src/index.ts` programmatic entrypoint) — verified with a real `npm pack` + isolated global install + `stratum init`/`query`, not just a dry-run
- [done] curl install script (`scripts/install.sh`) — installs the 3-file release layout into `~/.local/lib/stratum` + a PATH wrapper in `~/.local/bin`; falls back to `npm install -g stratum-db` when no release exists yet or npm isn't present. Verified with the real locally-built release artifact standing in for the (not yet existing) GitHub release download.
- [done] Standalone executable build (`scripts/build-binary.mjs`, esbuild + `@yao-pkg/pkg`) — **verified working end-to-end from a directory with no `node_modules` anywhere nearby**, including `stratum serve` (the web UI). Ships as 3 co-located files (`stratum`, `better_sqlite3.node`, `web-client/`), not literally one file — the native SQLite addon can't be embedded in a bundle; see AUDIT.md for why that's a real constraint, not laziness, and what was tried.
- [done] `.github/workflows/release.yml` — tag-triggered CI (macOS arm64/x64, Linux x64 → build, release, npm publish), written correctly but **not run/testable in this environment** (no CI runner here)
- [done] Public GitHub repo — **https://github.com/prakriti31/stratum**, created and pushed with the user's explicit go-ahead. All placeholder `stratum-db/stratum` URLs updated to the real path. No tagged release yet, so `.github/workflows/release.yml` hasn't actually run (see caveat above).

## Phase 5 — Launch polish

- [done] README comparison table re-verified against current competitor docs — found and fixed two real inaccuracies (DuckDB's DuckLake extension now has opt-in time travel; Dolt's `dolt sql` works local/no-server, contrary to the original draft's framing). See AUDIT.md for sources.
- [done] Demo GIF of the Time Machine slider — real `stratum serve` session recorded with Playwright + converted via ffmpeg, embedded at the top of the README (`docs/assets/demo-time-machine.gif`, 18.8s)
- [done] 3 example recipes written (`docs/recipes/`), each verified by actually running every command shown against a real database — undo a bad migration, answer an auditor's question, debug a support ticket
- [not started] `npm publish` / cutting a `v0.1.0` tag — both irreversible, externally-visible actions; left for explicit user sign-off (see AUDIT.md)

## Known issues

- **UPDATE statement parsing is regex-based, not a full SQL parser.** `SET ... WHERE ...` is split by finding the standalone word `WHERE`; a string literal in the `SET` clause containing the literal word "where" as its own word (e.g. `SET note = 'ask me WHERE'`) would mis-split. Documented trade-off, see AUDIT.md.
- **No `?` positional SQL parameters.** Query grammar takes one literal SQL string (values included), matching how the CLI/REPL/SQL editor are actually used — not a parameterized driver API. See AUDIT.md.
- **Row identity is SQLite's `rowid`.** Tables without a declared `INTEGER PRIMARY KEY` can, after a full delete + later re-insert of "the same" logical row, get a new internal `rowid` — Stratum treats it as a new row going forward. Recommend declaring an `INTEGER PRIMARY KEY` on tables you plan to time-travel/rollback (standard SQLite practice anyway). The web UI's inline edit/delete also depend on the real `rowid`, so this same caveat applies there.
- **`AS OF` supports one time-travel clause per statement.** No independent per-table `AS OF` within a single multi-table join yet.
- **`HISTORY`/`BLAME` WHERE clauses resolve against the *live* table** to find matching rows, then show history for those row ids. A row that's been fully deleted can't be targeted by a WHERE condition referencing its old values (only by inspecting `__stratum_history` directly, or via `HISTORY <table>` with no WHERE). The web UI's Blame popover has the same constraint for historical (AS-OF) views on tables without a declared PK.
- **No automated browser/API test suite yet** — Phase 3's web UI was verified manually with a real headless browser (Playwright) rather than via a committed test suite. Adding `@playwright/test` (or similar) as a real devDependency with a few smoke tests is reasonable follow-up work, not yet done.
- **No authentication on `stratum serve`.** It's a local admin console — binds to `127.0.0.1` only (fixed during Phase 3 self-review; originally bound to all interfaces, see AUDIT.md), matching the "local-first, no server required" positioning — but has no login/auth layer, so anyone with shell access to the same machine can reach it. Not hardened for exposure on a shared network or via port-forwarding; worth an explicit callout in the README if it isn't already there.
- **The standalone build is 3 files, not 1.** `stratum` + `better_sqlite3.node` + `web-client/` must ship and stay together (a native addon can't be embedded in a JS bundle). See AUDIT.md Phase 4 entry for the full reasoning — this is a real constraint of shipping a native SQLite binding in a single-executable Node tool, not an unfinished corner.
- **Release CI is written but unverified.** `.github/workflows/release.yml` follows standard GitHub Actions practice and mirrors the locally-verified `scripts/build-binary.mjs`, but there's no CI runner in this environment to actually execute it. Treat it as a strong first draft, not a proven pipeline, until it's run once for real.
