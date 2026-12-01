import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import {
  TidemarkDatabase,
  getBlame,
  requireTable,
  resolveDbPath,
  resolveRowIdsFromWhere,
} from "../../core/index.js";
import type { Row } from "../../core/types.js";
import { formatError, formatResult } from "../format.js";

export function registerBlame(program: Command): void {
  program
    .command("blame <db> <table>")
    .description("Show who changed each cell, and when (git blame, for data)")
    .option("--where <expr>", "filter which rows to blame (evaluated against current data)")
    .addHelpText(
      "after",
      `
Example:
  $ tidemark blame mydb users --where "id=42"`,
    )
    .action((dbName: string, table: string, opts: { where?: string }) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const db = new TidemarkDatabase(filePath);
      try {
        requireTable(db.raw, table);
        const rowIds = resolveRowIdsFromWhere(db.raw, table, opts.where ?? null);
        const records = getBlame(db.raw, table, rowIds);
        const rows: Row[] = records.map((r) => ({
          row_id: r.rowId,
          column: r.column,
          current_value: r.currentValue,
          previous_value: r.previousValue,
          changed_by: r.changedBy,
          changed_at: r.changedAt,
          op: r.op,
          version: r.txId,
        }));
        console.log(
          formatResult({
            kind: "rows",
            columns: [
              "row_id",
              "column",
              "current_value",
              "previous_value",
              "changed_by",
              "changed_at",
              "op",
              "version",
            ],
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
