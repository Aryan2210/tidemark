import chalk from "chalk";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TidemarkDatabase } from "../../core/index.js";
import { buildApiRouter } from "./api.js";

// Inside a pkg-packaged binary (see scripts/build-binary.mjs), bundling flattens this
// file's __dirname-relative path to the client build out from under it, so that build ships
// the client's static files as a sidecar next to the executable instead — same reasoning as
// nativeBindingPath() in src/core/db.ts.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = (process as unknown as { pkg?: unknown }).pkg
  ? path.join(path.dirname(process.execPath), "web-client")
  : path.resolve(__dirname, "../../../src/web/client/dist"); // dist/web/server/server.js -> src/web/client/dist

// Bind to localhost only: this API has no authentication and allows arbitrary SQL, cell
// edits, row deletes, and full-database rollback. It's a local admin console, not a service
// meant to be reachable from the network — matching the "no server required" positioning.
// (No CORS middleware either: the built client is served from this same origin/port, and
// the Vite dev server — see src/web/client/vite.config.ts — proxies /api server-side, so the
// browser never makes a cross-origin request to this API in either workflow. Adding
// permissive CORS here would only widen the attack surface for zero functional benefit.)
const BIND_HOST = "127.0.0.1";

export async function startServer(dbPath: string, port: number): Promise<void> {
  const db = new TidemarkDatabase(dbPath);
  const app = express();

  app.use(express.json());
  app.use("/api", buildApiRouter(db, { dbFile: path.basename(dbPath) }));

  app.use(express.static(CLIENT_DIST));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(CLIENT_DIST, "index.html"), (err) => {
      if (err) {
        res
          .status(503)
          .send(
            "Tidemark web UI hasn't been built yet. Run `npm run build:client` in this repo, or use `tidemark shell` / `tidemark query` in the meantime.",
          );
      }
    });
  });

  const server = app.listen(port, BIND_HOST, () => {
    console.log(chalk.bold(`Tidemark web UI — ${dbPath}`));
    console.log(chalk.green(`Listening on http://localhost:${port}`));
    console.log(chalk.dim("Press Ctrl+C to stop."));
  });

  const shutdown = (): void => {
    server.close();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
