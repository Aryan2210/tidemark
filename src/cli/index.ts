#!/usr/bin/env node
import { Command } from "commander";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerBlame } from "./commands/blame.js";
import { registerDiff } from "./commands/diff.js";
import { registerExport } from "./commands/export.js";
import { registerInit } from "./commands/init.js";
import { registerQuery } from "./commands/query.js";
import { registerRollback } from "./commands/rollback.js";
import { registerServe } from "./commands/serve.js";
import { registerShell } from "./commands/shell.js";
import { registerSnapshot } from "./commands/snapshot.js";

interface PkgMeta {
  version: string;
  description: string;
}

// Read (not require()) package.json: require()-ing JSON goes through Node's module
// resolution/compilation pipeline rather than plain file access. Falls back to a global
// scripts/build-binary.mjs injects into the single-file bundle it produces for the
// packaged executable, where package.json isn't present on disk relative to the running
// file (that build flattens everything into one bundled script).
function loadPkgMeta(): PkgMeta {
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const pkgJsonPath = path.resolve(__dirname, "../../package.json");
    return JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")) as PkgMeta;
  } catch {
    const injected = (globalThis as { __TIDEMARK_PKG_META__?: PkgMeta }).__TIDEMARK_PKG_META__;
    if (injected) return injected;
    throw new Error("Couldn't locate package.json to read Tidemark's version/description.");
  }
}

const pkg = loadPkgMeta();

const program = new Command();

program
  .name("tidemark")
  .description(pkg.description)
  .version(pkg.version, "-v, --version", "print the Tidemark version number")
  .addHelpText(
    "after",
    `
Examples:
  $ tidemark init mydb
  $ tidemark shell mydb
  $ tidemark query mydb "SELECT * FROM users AS OF '3 days ago'"
  $ tidemark serve mydb --port 4321
  $ tidemark snapshot mydb --tag=pre-migration
  $ tidemark rollback mydb --to=pre-migration
  $ tidemark diff mydb --table=users --from='2026-01-01' --to=NOW
  $ tidemark blame mydb users --where "id=42"
  $ tidemark export mydb --table=users --as-of='yesterday' --format=csv

Learn more: https://github.com/Aryan2210/tidemark`,
  );

registerInit(program);
registerShell(program);
registerQuery(program);
registerServe(program);
registerSnapshot(program);
registerRollback(program);
registerDiff(program);
registerBlame(program);
registerExport(program);

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
