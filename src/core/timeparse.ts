import * as chrono from "chrono-node";
import type Database from "better-sqlite3";
import { TimeResolutionError } from "./errors.js";
import { nowIso } from "./db.js";
import { unquote } from "./sqlshape.js";
import type { TimeResolution } from "./types.js";

function isIsoLike(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s);
}

/** The latest __tidemark_tx id at or before a wall-clock instant (0 if history predates it entirely). */
function latestTxIdAtOrBefore(db: Database.Database, isoInstant: string): number {
  const row = db
    .prepare(`SELECT COALESCE(MAX(tx_id), 0) AS id FROM __tidemark_tx WHERE changed_at <= ?`)
    .get(isoInstant) as { id: number };
  return row.id;
}

function currentMaxTxId(db: Database.Database): number {
  const row = db.prepare(`SELECT COALESCE(MAX(tx_id), 0) AS id FROM __tidemark_tx`).get() as { id: number };
  return row.id;
}

/**
 * Resolves an AS OF / DIFF / ROLLBACK time expression to a cutoff. The cutoff is expressed
 * as a __tidemark_tx id (cutoffTxId), not a raw timestamp comparison — transactions are a
 * strictly increasing sequence, so this stays correct even when two writes land in the same
 * millisecond (routine under back-to-back scripted writes, where ISO-string timestamps alone
 * can't tell two transactions apart). `cutoff` (ISO) is kept only for human-readable display.
 * Accepts, in priority order: literal NOW, a snapshot tag, a `v<n>` / bare integer
 * __tidemark_tx id, an ISO timestamp, or a natural-language phrase via chrono-node.
 */
export function resolveTimeExpression(db: Database.Database, rawExpr: string): TimeResolution {
  const expr = unquote(rawExpr);

  if (/^now$/i.test(expr)) {
    return { cutoffTxId: currentMaxTxId(db), cutoff: nowIso(), resolvedFrom: "current time" };
  }

  const snapshot = db.prepare(`SELECT tx_id, changed_at FROM __tidemark_snapshots WHERE tag = ?`).get(expr) as
    { tx_id: number; changed_at: string } | undefined;
  if (snapshot) {
    return { cutoffTxId: snapshot.tx_id, cutoff: snapshot.changed_at, resolvedFrom: `snapshot "${expr}"` };
  }

  const versionMatch = /^v(\d+)$/i.exec(expr) ?? (/^\d+$/.test(expr) ? [expr, expr] : null);
  if (versionMatch?.[1]) {
    const txId = Number(versionMatch[1]);
    const tx = db.prepare(`SELECT changed_at FROM __tidemark_tx WHERE tx_id = ?`).get(txId) as
      { changed_at: string } | undefined;
    if (tx) return { cutoffTxId: txId, cutoff: tx.changed_at, resolvedFrom: `version v${txId}` };
    throw new TimeResolutionError(rawExpr, `There's no version v${txId} in this database's history.`);
  }

  if (isIsoLike(expr)) {
    const parsed = new Date(expr);
    if (!Number.isNaN(parsed.getTime())) {
      const iso = parsed.toISOString();
      return { cutoffTxId: latestTxIdAtOrBefore(db, iso), cutoff: iso, resolvedFrom: `timestamp ${expr}` };
    }
  }

  const chronoResult = chrono.parseDate(expr, new Date(), { forwardDate: false });
  if (chronoResult) {
    const iso = chronoResult.toISOString();
    return { cutoffTxId: latestTxIdAtOrBefore(db, iso), cutoff: iso, resolvedFrom: `"${expr}"` };
  }

  throw new TimeResolutionError(rawExpr);
}
