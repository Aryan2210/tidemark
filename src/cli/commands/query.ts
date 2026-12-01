import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import { TidemarkDatabase, resolveDbPath } from "../../core/index.js";
import { formatError, formatResult } from "../format.js";

export function registerQuery(program: Command): void {
  program
    .command("query <db> <sql>")
    .description("Run a single query and print the result")
    .addHelpText(
      "after",
      `
Examples:
  $ tidemark query mydb "SELECT * FROM users"
  $ tidemark query mydb "SELECT * FROM users AS OF 'yesterday'"
  $ tidemark query mydb "DIFF users BETWEEN '2026-01-01' AND NOW"
  $ tidemark query mydb "HISTORY users WHERE id = 42"`,
    )
    .action((dbName: string, sql: string) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const db = new TidemarkDatabase(filePath);
      try {
        const result = db.query(sql);
        const output = formatResult(result);
        if (output) console.log(output);
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      } finally {
        db.close();
      }
    });
}
