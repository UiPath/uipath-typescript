/** Matches single-quote characters in OData string literals, escaped to `''` by `escapeODataString`. */
const SINGLE_QUOTE_RE = /'/g;

/** Escapes a value for use inside a single-quoted OData string literal. */
export function escapeODataString(value: string): string {
  return value.replace(SINGLE_QUOTE_RE, "''");
}
