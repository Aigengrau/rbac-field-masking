/**
 * Capabilities — the atomic units of authorisation.
 *
 * Nothing in this system is gated by a role name. A role is only a named
 * bundle of capabilities (see roles.ts); route guards check capabilities, the
 * navigation is generated from capabilities, and sensitive fields are stripped
 * by `field:*` capabilities.
 *
 * This array is a CLOSED vocabulary. The server rejects any grant that is not
 * in it and the frontend types against it, so a typo in a seed file or a
 * migration is a compile error or a startup failure rather than a permission
 * that silently never matches — which is the failure mode that leaves someone
 * locked out, or worse, a guard that silently never fires.
 */

export const CAPABILITIES = [
  // ── Section visibility: drives the nav and the coarse route guards ───────
  'view:orders',
  'view:customers',
  'view:purchasing',
  /**
   * Separate from `view:purchasing` on purpose.
   *
   * The market-analysis screen is shared by sales and purchasing. Granting a
   * salesperson `view:purchasing` so they could see one board would also hand
   * them stock management, price-list analysis and the supplier matrix — three
   * screens they did not ask for and should not have. A screen that serves
   * more than one role gets its own capability rather than borrowing another
   * role's.
   */
  'view:market',
  'view:reports',
  'view:admin',

  // ── Actions ─────────────────────────────────────────────────────────────
  'order:create',
  'order:approve',
  'order:cancel',
  'customer:edit',
  'user:manage',

  // ── Field-level reads ───────────────────────────────────────────────────
  /**
   * These do not gate a screen; they gate specific keys in the response body.
   * See masking.ts. They are capabilities like any other so that one grant
   * mechanism, one audit trail and one admin UI cover both kinds of access.
   */
  'field:cost',
  'field:margin',
  'field:supplier',
  'field:contact_pii',
] as const;

export type Capability = (typeof CAPABILITIES)[number];

const CAPABILITY_SET: ReadonlySet<string> = new Set(CAPABILITIES);

export function isCapability(value: string): value is Capability {
  return CAPABILITY_SET.has(value);
}

/**
 * Validates a grant list coming from outside the type system — a database
 * row, a seed file, a JWT. Unknown entries are an error, not something to
 * filter out quietly: a capability that was renamed in code but not in the
 * database must fail loudly at boot, not degrade into a missing permission
 * that somebody debugs six weeks later.
 */
export function parseCapabilities(values: readonly string[]): Capability[] {
  const unknown = values.filter(v => !isCapability(v));
  if (unknown.length) {
    throw new Error(
      `Unknown capabilities: ${unknown.join(', ')}. ` +
      `The vocabulary in capabilities.ts is closed — add it there first.`,
    );
  }
  return values as Capability[];
}
