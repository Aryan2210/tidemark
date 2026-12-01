/** Base class for errors meant to be shown to the user verbatim (CLI/REPL/web UI), not stack traces. */
export class TidemarkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TidemarkError";
  }
}

export class TimeResolutionError extends TidemarkError {
  constructor(expr: string, detail?: string) {
    super(
      `Couldn't resolve "${expr}" to a point in time.` +
        (detail ? ` ${detail}` : "") +
        ` Try an ISO date ("2026-07-01"), a relative phrase ("3 days ago"), a snapshot tag, or a version id.`,
    );
    this.name = "TimeResolutionError";
  }
}

export class QuerySyntaxError extends TidemarkError {
  constructor(message: string) {
    super(message);
    this.name = "QuerySyntaxError";
  }
}

export class ReservedTableError extends TidemarkError {
  constructor(table: string) {
    super(`"${table}" is a reserved Tidemark internal table and can't be read or written directly.`);
    this.name = "ReservedTableError";
  }
}

export class UnknownTableError extends TidemarkError {
  constructor(table: string) {
    super(`No table named "${table}" in this database.`);
    this.name = "UnknownTableError";
  }
}
