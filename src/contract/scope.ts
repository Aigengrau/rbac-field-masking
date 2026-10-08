/**
 * Scope is not a permission.
 *
 * This is the distinction that took longest to get right, and the one most
 * worth stealing.
 *
 * A capability answers "may this person open this screen?" — a yes/no property
 * of the person's rights.
 *
 * A scope answers "how much do they see once they are on it?" — a property of
 * their *record*: which company they belong to, which region they cover.
 *
 * Conflating them produces a capability explosion. Model region as a
 * permission and you need `view:market:eu`, `view:market:apac`,
 * `view:market:us`, then the same again for every other scoped screen, then a
 * migration every time the business opens a region. Model it as data and the
 * screen keeps one capability for ever, and opening a region is a row.
 *
 * So: capabilities gate the route and the fields; scope becomes a WHERE
 * clause. Both are enforced server-side, and neither substitutes for the
 * other — a user with `view:market` and no regions sees an empty board, not
 * a 403, because they are allowed to be there and there is nothing in it for
 * them.
 */

export interface Scope {
  /** Legal entities the caller may see rows for. Empty ⇒ none. */
  companyIds: readonly number[];
  /** Supplier regions the caller covers. `undefined` ⇒ unrestricted. */
  regionIds?: readonly number[];
}

export const UNSCOPED: Scope = { companyIds: [], regionIds: undefined };

/**
 * Builds the scope predicate for a query.
 *
 * Returns parameterised SQL rather than a string with values in it, and
 * returns `FALSE` — not an empty string — when the caller has no companies.
 * An empty predicate would silently widen the query to everything, which is
 * the single worst way for this kind of code to fail.
 */
export function scopePredicate(
  scope: Scope,
  columns: { company: string; region?: string },
  startIndex = 1,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const clauses: string[] = [];
  let i = startIndex;

  if (!scope.companyIds.length) {
    return { sql: 'FALSE', params: [] };
  }
  clauses.push(`${columns.company} = ANY($${i++}::int[])`);
  params.push([...scope.companyIds]);

  // `undefined` means unrestricted; an empty array means "covers no region",
  // which must match nothing rather than everything.
  if (columns.region && scope.regionIds !== undefined) {
    if (!scope.regionIds.length) return { sql: 'FALSE', params: [] };
    clauses.push(`${columns.region} = ANY($${i++}::int[])`);
    params.push([...scope.regionIds]);
  }

  return { sql: clauses.join(' AND '), params };
}
