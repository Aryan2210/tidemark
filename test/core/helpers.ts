import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TidemarkDatabase } from "../../src/core/index.js";

/** Opens a fresh Tidemark database in a temp dir; caller should call cleanup() in afterEach. */
export function openTempDb(): { db: TidemarkDatabase; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tidemark-test-"));
  const filePath = path.join(dir, "test.tide");
  const db = new TidemarkDatabase(filePath);
  return {
    db,
    cleanup: () => {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Sleeps a few ms so consecutive writes get distinguishable changed_at timestamps in tests. */
export function tick(ms = 5): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
