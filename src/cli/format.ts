import chalk from "chalk";
import Table from "cli-table3";
import { TidemarkError } from "../core/errors.js";
import type { QueryResult, SqlValue } from "../core/types.js";

export function formatCell(value: SqlValue): string {
  if (value === null || value === undefined) return chalk.dim("NULL");
  if (Buffer.isBuffer(value)) return chalk.dim(`<blob ${value.length}b>`);
  return String(value);
}

export function formatResult(result: QueryResult): string {
  if (result.kind === "info") {
    return result.message ? chalk.green(result.message) : "";
  }
  if (result.rows.length === 0) {
    return chalk.dim("(0 rows)");
  }
  const table = new Table({ head: result.columns.map((c) => chalk.cyan.bold(c)) });
  for (const row of result.rows) {
    table.push(result.columns.map((c) => formatCell(row[c] ?? null)));
  }
  const count = result.rows.length;
  return `${table.toString()}\n${chalk.dim(`(${count} row${count === 1 ? "" : "s"})`)}`;
}

export function formatError(err: unknown): string {
  if (err instanceof TidemarkError) return chalk.red(`Error: ${err.message}`);
  if (err instanceof Error) return chalk.red(`Error: ${err.message}`);
  return chalk.red(`Error: ${String(err)}`);
}
