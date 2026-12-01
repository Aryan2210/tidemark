import type { Command } from "commander";
import chalk from "chalk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { TidemarkDatabase, listUserTables, resolveDbPath } from "../../core/index.js";
import { formatError, formatResult } from "../format.js";

const HISTORY_FILE = path.join(os.homedir(), ".tidemark_history");
const HISTORY_LIMIT = 1000;

const KEYWORDS = [
  "SELECT",
  "FROM",
  "WHERE",
  "INSERT INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE FROM",
  "CREATE TABLE",
  "DROP TABLE",
  "ORDER BY",
  "GROUP BY",
  "LIMIT",
  "AS OF",
  "DIFF",
  "BETWEEN",
  "AND",
  "HISTORY",
  "BLAME",
  "SNAPSHOT",
  "ROLLBACK",
  "TO",
  "NOW",
];

const HELP_TEXT = `
Tidemark shell — ordinary SQL plus time-travel verbs. Statements end with ";".

  SELECT * FROM users;
  SELECT * FROM users AS OF '3 days ago';
  DIFF users BETWEEN '2026-01-01' AND NOW;
  HISTORY users WHERE id = 42;
  BLAME users WHERE id = 42;
  SNAPSHOT users AS 'pre-migration';
  ROLLBACK users TO 'pre-migration';

Dot-commands (no trailing ";"):
  .tables            list tables
  .schema <table>    show a table's CREATE statement
  .snapshots         list snapshot tags
  .help              this message
  .exit / .quit      leave the shell
`;

function loadHistory(): string[] {
  try {
    return fs
      .readFileSync(HISTORY_FILE, "utf8")
      .split("\n")
      .filter((l) => l.trim().length > 0)
      .slice(-HISTORY_LIMIT)
      .reverse();
  } catch {
    return [];
  }
}

function appendHistory(statement: string): void {
  try {
    fs.appendFileSync(HISTORY_FILE, statement.replace(/\n/g, " ") + "\n");
  } catch {
    // best-effort — a missing/unwritable history file shouldn't break the shell
  }
}

function makeCompleter(db: TidemarkDatabase): (line: string) => [string[], string] {
  return (line: string) => {
    const tables = listUserTables(db.raw);
    const candidates = [...KEYWORDS, ...tables];
    const lastWordMatch = /[A-Za-z_][A-Za-z0-9_]*$/.exec(line);
    const lastWord = lastWordMatch ? lastWordMatch[0] : "";
    const hits = candidates.filter((c) => c.toLowerCase().startsWith(lastWord.toLowerCase()));
    return [hits.length > 0 ? hits : candidates, lastWord];
  };
}

function handleDotCommand(cmd: string, db: TidemarkDatabase, rl: readline.Interface): void {
  const [name, ...args] = cmd.slice(1).trim().split(/\s+/);
  switch (name) {
    case "exit":
    case "quit":
      rl.close();
      return;
    case "help":
      console.log(HELP_TEXT);
      return;
    case "tables": {
      const tables = listUserTables(db.raw);
      console.log(tables.length > 0 ? tables.join("\n") : chalk.dim("(no tables)"));
      return;
    }
    case "schema": {
      const table = args[0];
      if (!table) {
        console.log(chalk.red("Usage: .schema <table>"));
        return;
      }
      const row = db.raw
        .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`)
        .get(table) as { sql: string } | undefined;
      console.log(row ? row.sql : chalk.red(`No such table: ${table}`));
      return;
    }
    case "snapshots": {
      const result = db.query(
        `SELECT tag, changed_at, table_scope FROM __tidemark_snapshots ORDER BY changed_at DESC`,
      );
      console.log(formatResult(result));
      return;
    }
    default:
      console.log(chalk.red(`Unknown command "${cmd}". Type .help for a list.`));
  }
}

function runStatement(db: TidemarkDatabase, statement: string): void {
  try {
    const result = db.query(statement);
    const output = formatResult(result);
    if (output) console.log(output);
  } catch (err) {
    console.error(formatError(err));
  }
}

export function registerShell(program: Command): void {
  program
    .command("shell <db>")
    .alias("repl")
    .description("Open an interactive REPL against the database")
    .addHelpText(
      "after",
      `
Example:
  $ tidemark shell mydb
  tidemark> SELECT * FROM users AS OF '3 days ago';`,
    )
    .action((dbName: string) => {
      const filePath = resolveDbPath(dbName);
      const db = new TidemarkDatabase(filePath);

      console.log(chalk.bold(`Tidemark shell — ${filePath}`));
      console.log(
        chalk.dim(`SQL + time-travel verbs. End statements with ";". Type .help for tips, .exit to quit.`),
      );

      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        history: loadHistory(),
        prompt: "tidemark> ",
        completer: makeCompleter(db),
      });

      let buffer = "";
      rl.prompt();

      rl.on("line", (line) => {
        const trimmed = line.trim();

        if (buffer.length === 0 && trimmed.startsWith(".")) {
          handleDotCommand(trimmed, db, rl);
          rl.prompt();
          return;
        }
        if (buffer.length === 0 && trimmed.length === 0) {
          rl.prompt();
          return;
        }

        buffer += (buffer ? "\n" : "") + line;
        if (/;\s*$/.test(buffer.trim())) {
          const statement = buffer.trim();
          buffer = "";
          rl.setPrompt("tidemark> ");
          appendHistory(statement);
          runStatement(db, statement);
        } else {
          rl.setPrompt("     -> ");
        }
        rl.prompt();
      });

      rl.on("close", () => {
        db.close();
        console.log();
        process.exit(0);
      });
    });
}
