import type { Command } from "commander";
import fs from "node:fs";
import chalk from "chalk";
import { resolveDbPath } from "../../core/index.js";

export function registerServe(program: Command): void {
  program
    .command("serve <db>")
    .description("Start the local web UI")
    .option("--port <port>", "port to listen on", "4321")
    .addHelpText(
      "after",
      `
Example:
  $ tidemark serve mydb --port 4321
  Local web UI running at http://localhost:4321`,
    )
    .action(async (dbName: string, opts: { port: string }) => {
      const filePath = resolveDbPath(dbName);
      if (!fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} doesn't exist. Run "tidemark init ${dbName}" first.`));
        process.exitCode = 1;
        return;
      }
      const port = Number(opts.port);
      if (!Number.isInteger(port) || port <= 0) {
        console.error(chalk.red(`Error: --port must be a positive integer (got "${opts.port}").`));
        process.exitCode = 1;
        return;
      }
      const { startServer } = await import("../../web/server/server.js");
      await startServer(filePath, port);
    });
}
