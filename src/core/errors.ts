/** Base class for errors meant to be shown to the user verbatim (CLI/REPL/web UI), not stack traces. */
export class StratumError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StratumError";
  }
}

export class TimeResolutionError extends StratumError {
  constructor(expr: string, detail?: string) {
    super(
      `Couldn't resolve "${expr}" to a point in time.` +
        (detail ? ` ${detail}` : "") +
        ` Try an ISO date ("2026-07-01"), a relative phrase ("3 days ago"), a snapshot tag, or a version id.`,
    );
    this.name = "TimeResolutionError";
  }
}

export class QuerySyntaxError extends StratumError {
  constructor(message: string) {
    super(message);
    this.name = "QuerySyntaxError";
  }
}

export class ReservedTableError extends StratumError {
  constructor(table: string) {
    super(`"${table}" is a reserved Stratum internal table and can't be read or written directly.`);
    this.name = "ReservedTableError";
  }
}

export class UnknownTableError extends StratumError {
  constructor(table: string) {
    super(`No table named "${table}" in this database.`);
    this.name = "UnknownTableError";
  }
}
