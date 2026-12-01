import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import {
  TidemarkDatabase,
  reconstructTableAsOf,
  requireTable,
  resolveDbPath,
  resolveTimeExpression,
} from "../../core/index.js";
import { isTransferFormat, toCsv, toJson, toSqlInserts } from "../../core/transfer.js";
import type { Row } from "../../core/types.js";
import { formatError } from "../format.js";

export function registerExport(program: Command): void {
  program
    .command("export <db>")
    .description("Export table data as CSV, JSON, or SQL")
    .requiredOption("--table <name>", "table to export")
    .option("--as-of <time>", "export data as it existed at a point in time, instead of the current state")
    .option("--format <fmt>", "csv, json, or sql", "csv")
    .option("--out <file>", "write to a file instead of stdout")
    .addHelpText(
      "after",
      `
Examples:
  $ tidemark export mydb --table=users --format=csv
  $ tidemark export mydb --table=users --as-of='yesterday' --format=json --out=snapshot.json`,
    )
    .action((dbName: string, opts: { table: string; asOf?: string; format: string; out?: string }) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const format = opts.format.toLowerCase();
      if (!isTransferFormat(format)) {
        console.error(chalk.red(`Error: --format must be one of csv, json, sql (got "${opts.format}").`));
        process.exitCode = 1;
        return;
      }

      const db = new TidemarkDatabase(filePath);
      try {
        requireTable(db.raw, opts.table);
        const cols = db.raw.prepare(`PRAGMA table_info("${opts.table}")`).all() as { name: string }[];
        const columns = cols.map((c) => c.name);

        let rows: Row[];
        if (opts.asOf) {
          const cutoffTxId = resolveTimeExpression(db.raw, opts.asOf).cutoffTxId;
          rows = reconstructTableAsOf(db.raw, opts.table, cutoffTxId).map((r) => r.values);
        } else {
          rows = db.raw.prepare(`SELECT * FROM "${opts.table}"`).all() as Row[];
        }

        const output =
          format === "csv"
            ? toCsv(columns, rows)
            : format === "json"
              ? toJson(columns, rows)
              : toSqlInserts(opts.table, columns, rows);

        if (opts.out) {
          fs.writeFileSync(opts.out, output + "\n");
          console.log(chalk.green(`Exported ${rows.length} row(s) to ${opts.out}`));
        } else {
          console.log(output);
        }
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      } finally {
        db.close();
      }
    });
}
