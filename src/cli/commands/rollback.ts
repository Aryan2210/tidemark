import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import {
  TidemarkDatabase,
  applyRollback,
  listUserTables,
  planRollback,
  resolveDbPath,
  resolveTimeExpression,
  requireTable,
} from "../../core/index.js";
import { formatError } from "../format.js";

export function registerRollback(program: Command): void {
  program
    .command("rollback <db>")
    .description("Revert a database (or one table) to a point in time")
    .requiredOption(
      "--to <time>",
      "target point in time (ISO date, relative phrase, snapshot tag, or version id)",
    )
    .option("--table <name>", "limit the rollback to a single table")
    .addHelpText(
      "after",
      `
A rollback is applied as new writes, not a history rewrite — the reverted state (and the
mistake you're undoing) both remain visible in HISTORY/BLAME afterward.

Examples:
  $ tidemark rollback mydb --to=pre-migration
  $ tidemark rollback mydb --table=users --to='3 days ago'`,
    )
    .action((dbName: string, opts: { to: string; table?: string }) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const db = new TidemarkDatabase(filePath);
      try {
        const cutoffTxId = resolveTimeExpression(db.raw, opts.to).cutoffTxId;
        const tables = opts.table ? [opts.table] : listUserTables(db.raw);
        if (opts.table) requireTable(db.raw, opts.table);

        let inserted = 0;
        let updated = 0;
        let deleted = 0;
        for (const table of tables) {
          const plan = planRollback(db.raw, table, cutoffTxId);
          const summary = applyRollback(db.store, table, plan);
          inserted += summary.inserted;
          updated += summary.updated;
          deleted += summary.deleted;
        }
        console.log(
          chalk.green(
            `Rolled back ${tables.length} table${tables.length === 1 ? "" : "s"} to ${opts.to}: ` +
              `${inserted} inserted, ${updated} updated, ${deleted} deleted.`,
          ),
        );
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      } finally {
        db.close();
      }
    });
}
