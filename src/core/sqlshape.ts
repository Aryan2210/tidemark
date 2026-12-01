import { QuerySyntaxError } from "./errors.js";

export type StatementKind =
  "SELECT" | "INSERT" | "UPDATE" | "DELETE" | "CREATE" | "DROP" | "ALTER" | "PRAGMA" | "OTHER";

const IDENT = `(?:"[^"]+"|\`[^\`]+\`|\\[[^\\]]+\\]|[A-Za-z_][A-Za-z0-9_]*)`;

export function classifyStatement(sql: string): StatementKind {
  const m = /^\s*([A-Za-z]+)/.exec(sql);
  const kw = m?.[1]?.toUpperCase();
  switch (kw) {
    case "SELECT":
    case "INSERT":
    case "UPDATE":
    case "DELETE":
    case "CREATE":
    case "DROP":
    case "ALTER":
    case "PRAGMA":
      return kw;
    default:
      return "OTHER";
  }
}

/** Unquotes a query-grammar literal used after AS OF / BETWEEN / AS / TO ('...' or "..." or a bare word/tag). */
export function unquote(raw: string): string {
  const t = raw.trim();
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
    return t.slice(1, -1);
  }
  return t;
}

export function stripQuotes(ident: string): string {
  if ((ident.startsWith('"') && ident.endsWith('"')) || (ident.startsWith("`") && ident.endsWith("`"))) {
    return ident.slice(1, -1);
  }
  if (ident.startsWith("[") && ident.endsWith("]")) return ident.slice(1, -1);
  return ident;
}

export function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

export function stripTrailingSemicolon(sql: string): string {
  return sql.trim().replace(/;\s*$/, "");
}

export interface UpdateShape {
  table: string;
  whereClause: string | null;
}

export interface DeleteShape {
  table: string;
  whereClause: string | null;
}

export function extractInsertTable(sql: string): string {
  const m = new RegExp(`^\\s*INSERT\\s+(?:OR\\s+\\w+\\s+)?INTO\\s+(${IDENT})`, "i").exec(sql);
  if (!m?.[1]) {
    throw new QuerySyntaxError(
      `Couldn't find a table name in this INSERT statement. Expected "INSERT INTO <table> ...".`,
    );
  }
  return stripQuotes(m[1]);
}

/**
 * Splits "SET col = val, ... WHERE ..." into the WHERE clause text (or null).
 * Regex-based, so a literal string value containing the standalone word WHERE
 * (e.g. SET note = 'ask me WHERE') would be mis-split — a documented v1 limitation.
 */
export function extractUpdateShape(sql: string): UpdateShape {
  const m = new RegExp(`^\\s*UPDATE\\s+(${IDENT})\\s+SET\\s+([\\s\\S]*)$`, "i").exec(sql);
  if (!m?.[1] || m[2] === undefined) {
    throw new QuerySyntaxError(
      `Couldn't parse this UPDATE statement. Expected "UPDATE <table> SET <col> = <value>[, ...] [WHERE ...]".`,
    );
  }
  const table = stripQuotes(m[1]);
  const rest = stripTrailingSemicolon(m[2]);
  const whereMatch = /\bWHERE\b([\s\S]*)$/i.exec(rest);
  const whereClause = whereMatch?.[1] ? whereMatch[1].trim() : null;
  return { table, whereClause };
}

export function extractDeleteShape(sql: string): DeleteShape {
  const m = new RegExp(`^\\s*DELETE\\s+FROM\\s+(${IDENT})\\s*(?:WHERE\\s+([\\s\\S]*))?$`, "i").exec(
    stripTrailingSemicolon(sql),
  );
  if (!m?.[1]) {
    throw new QuerySyntaxError(
      `Couldn't parse this DELETE statement. Expected "DELETE FROM <table> [WHERE ...]".`,
    );
  }
  return { table: stripQuotes(m[1]), whereClause: m[2] ? m[2].trim() : null };
}

/** Table name Tidemark's own verbs (AS OF, DIFF, HISTORY, BLAME, SNAPSHOT, ROLLBACK) act on. */
export function extractLeadingTable(rest: string): { table: string; remainder: string } {
  const m = new RegExp(`^\\s*(${IDENT})([\\s\\S]*)$`).exec(rest);
  if (!m?.[1]) throw new QuerySyntaxError(`Expected a table name here: "${rest.trim()}"`);
  return { table: stripQuotes(m[1]), remainder: (m[2] ?? "").trim() };
}
