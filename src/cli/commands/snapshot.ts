import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import { TidemarkDatabase, createSnapshot, resolveDbPath } from "../../core/index.js";
import { formatError } from "../format.js";

export function registerSnapshot(program: Command): void {
  program
    .command("snapshot <db>")
    .description("Manually tag the current point in time")
    .requiredOption("--tag <name>", "name for this snapshot")
    .option("--table <name>", "note a table this snapshot is meant for (snapshot tags resolve database-wide)")
    .addHelpText(
      "after",
      `
Example:
  $ tidemark snapshot mydb --tag=pre-migration
  Snapshot "pre-migration" created.

Use the tag later with AS OF / DIFF / ROLLBACK: tidemark query mydb "SELECT * FROM users AS OF 'pre-migration'"`,
    )
    .action((dbName: string, opts: { tag: string; table?: string }) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const db = new TidemarkDatabase(filePath);
      try {
        createSnapshot(db.raw, opts.tag, opts.table ?? null);
        console.log(chalk.green(`Snapshot "${opts.tag}" created.`));
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      } finally {
        db.close();
      }
    });
}
