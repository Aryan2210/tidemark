import chalk from "chalk";
import type { Command } from "commander";
import fs from "node:fs";
import { StratumDatabase } from "../../core/index.js";
import { resolveDbPath } from "../../core/db.js";
import { formatError } from "../format.js";

export function registerInit(program: Command): void {
  program
    .command("init <name>")
    .description("Create a new Stratum database (<name>.strat)")
    .addHelpText("after", `\nExample:\n  $ stratum init mydb\n  Created mydb.strat`)
    .action((name: string) => {
      const filePath = resolveDbPath(name);
      if (fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} already exists.`));
        process.exitCode = 1;
        return;
      }
      try {
        const db = new StratumDatabase(filePath);
        db.close();
        console.log(chalk.green(`Created ${filePath}`));
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      }
    });
}
