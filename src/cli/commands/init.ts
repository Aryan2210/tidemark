import chalk from "chalk";
import type { Command } from "commander";
import fs from "node:fs";
import { TidemarkDatabase } from "../../core/index.js";
import { resolveDbPath } from "../../core/db.js";
import { formatError } from "../format.js";

export function registerInit(program: Command): void {
  program
    .command("init <name>")
    .description("Create a new Tidemark database (<name>.tide)")
    .addHelpText("after", `\nExample:\n  $ tidemark init mydb\n  Created mydb.tide`)
    .action((name: string) => {
      const filePath = resolveDbPath(name);
      if (fs.existsSync(filePath)) {
        console.error(chalk.red(`Error: ${filePath} already exists.`));
        process.exitCode = 1;
        return;
      }
      try {
        const db = new TidemarkDatabase(filePath);
        db.close();
        console.log(chalk.green(`Created ${filePath}`));
      } catch (err) {
        console.error(formatError(err));
        process.exitCode = 1;
      }
    });
}
