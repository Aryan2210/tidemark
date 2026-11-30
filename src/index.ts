/**
 * Programmatic entrypoint for `import { StratumDatabase } from "stratum-db"`.
 * The CLI (`bin/stratum.js`) does not use this — it imports `src/cli/index.ts` directly.
 * This exists for embedding Stratum in another Node app without shelling out to the CLI.
 */
export * from "./core/index.js";
