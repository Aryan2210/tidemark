import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import {
  TidemarkDatabase,
  diffTable,
  requireTable,
  resolveDbPath,
  resolveTimeExpression,
} from "../../core/index.js";
import type { Row } from "../../core/types.js";
import { formatError, formatResult } from "../format.js";

export function registerDiff(program: Command): void {
  program
    .command("diff <db>")
    .description("Row-level diff between two points in time")
    .requiredOption("--table <name>", "table to diff")
    .requiredOption("--from <time>", "start of the range")
    .requiredOption("--to <time>", "end of the range (or NOW)")
    .addHelpText(
      "after",
      `
Example:
  $ tidemark diff mydb --table=users --from='2026-01-01' --to=NOW`,
    )
    .action((dbName: string, opts: { table: string; from: string; to: string }) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const db = new TidemarkDatabase(filePath);
      try {
        requireTable(db.raw, opts.table);
        const from = resolveTimeExpression(db.raw, opts.from).cutoffTxId;
        const to = resolveTimeExpression(db.raw, opts.to).cutoffTxId;
        const entries = diffTable(db.raw, opts.table, from, to);
        const rows: Row[] = entries.map((e) => ({
          change: e.change,
          row_id: e.rowId,
          column: e.column,
          old_value: e.oldValue,
          new_value: e.newValue,
        }));
        console.log(
          formatResult({
            kind: "rows",
            columns: ["change", "row_id", "column", "old_value", "new_value"],
            rows,
          }),
        );
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      } finally {
        db.close();
      }
    });
}
