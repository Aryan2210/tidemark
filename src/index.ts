/**
 * Programmatic entrypoint for `import { TidemarkDatabase } from "tidemark-db"`.
 * The CLI (`bin/tidemark.js`) does not use this — it imports `src/cli/index.ts` directly.
 * This exists for embedding Tidemark in another Node app without shelling out to the CLI.
 */
export * from "./core/index.js";
