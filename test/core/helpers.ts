import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StratumDatabase } from "../../src/core/index.js";

/** Opens a fresh Stratum database in a temp dir; caller should call cleanup() in afterEach. */
export function openTempDb(): { db: StratumDatabase; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stratum-test-"));
  const filePath = path.join(dir, "test.strat");
  const db = new StratumDatabase(filePath);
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
