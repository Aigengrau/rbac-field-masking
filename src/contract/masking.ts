/**
 * Output masking.
 *
 * THE RULE: masking happens on the way OUT, at the serialisation boundary.
 *
 * The tempting alternative is to hide sensitive fields in the UI, or to pick
 * columns per role in each query. Both fail the same way: the data still
 * reaches the client, or it reaches it from the one endpoint somebody forgot
 * to special-case. A warehouse worker should never receive the cost and margin
 * *bytes* — not receive them and have them hidden. Then "did we leak margin?"
 * is answerable by looking at one function instead of auditing every query and
 * every component.
 *
 * Modules declare which keys are sensitive by mapping a response field name to
 * the capability that unlocks it. The registry is flat and matches on the key
 * name anywhere in the payload, which is what makes it hard to forget — and
 * also what makes the naming caveat below matter.
 */
import type { Capability } from './capabilities.js';

/**
 * Field name → the capability required to see it.
 *
 * ⚠️ NAME THESE PRECISELY. The registry is flat and strikes by key name at any
 * depth, so a generic key masks that key everywhere. `supplier_full_name` is
 * listed rather than a bare `full_name` for exactly this reason: `full_name`
 * is also a customer's own name, and a generic entry would blank the customer
 * card for every user who lacks the supplier-pricing right. Too-generic a key
 * breaks unrelated screens; too-specific a key leaks through an alias. Both
 * are tested.
 */
export const FIELD_CAPABILITY: Readonly<Record<string, Capability>> = {
  // Cost
  cost: 'field:cost',
  unit_cost: 'field:cost',
  landed_cost: 'field:cost',
  purchase_price: 'field:cost',

  // Margin
  margin: 'field:margin',
  margin_pct: 'field:margin',
  markup: 'field:margin',
  profit: 'field:margin',

  // Where we buy — commercially the most sensitive thing in the system
  supplier: 'field:supplier',
  supplier_id: 'field:supplier',
  supplier_name: 'field:supplier',
  /** The long form is gated by the same right as the short form. Otherwise the
   *  label becomes a way around the mask: a code like "PU" means nothing to an
   *  outsider, but "Perfume Unlimited" is the answer to "who do they buy
   *  from?" — which is the question the mask exists to prevent. */
  supplier_full_name: 'field:supplier',
  supplier_price: 'field:supplier',

  // Personal data
  email: 'field:contact_pii',
  phone: 'field:contact_pii',
  contact_email: 'field:contact_pii',
  contact_phone: 'field:contact_pii',
};

export interface Masker {
  /** True when the caller holds the capability. */
  can(capability: Capability): boolean;
}

/**
 * Removes every guarded key the caller may not see, recursively.
 *
 * Keys are DELETED, not set to null. A null tells the client a value exists
 * and is being withheld, which is itself a disclosure — "this order has a
 * margin and you cannot see it" versus "orders have no margin field for you".
 * For a UI that needs to distinguish "absent" from "masked", return a separate
 * list of masked keys rather than leaking it through the value.
 *
 * `extra` lets a module add per-DTO entries without widening the global
 * registry — the right place for a key that is sensitive in one response shape
 * and innocuous in another.
 */
export function maskObject<T>(
  payload: T,
  masker: Masker,
  extra: Readonly<Record<string, Capability>> = {},
): T {
  const registry = { ...FIELD_CAPABILITY, ...extra };
  const seen = new WeakSet<object>();

  const walk = (value: unknown): unknown => {
    if (value === null || typeof value !== 'object') return value;

    // Cycles are possible once payloads are assembled from ORM entities, and
    // an infinite recursion inside the security layer is a denial of service.
    if (seen.has(value)) return value;
    seen.add(value);

    if (Array.isArray(value)) return value.map(walk);
    if (value instanceof Date) return value;

    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      const required = registry[key];
      if (required && !masker.can(required)) continue; // dropped entirely
      out[key] = walk(v);
    }
    return out;
  };

  return walk(payload) as T;
}

/** Which keys a given caller would lose — for tests and for an admin screen
 *  that explains why a field is missing. */
export function maskedKeysFor(
  masker: Masker,
  extra: Readonly<Record<string, Capability>> = {},
): string[] {
  const registry = { ...FIELD_CAPABILITY, ...extra };
  return Object.entries(registry)
    .filter(([, cap]) => !masker.can(cap))
    .map(([key]) => key)
    .sort();
}
