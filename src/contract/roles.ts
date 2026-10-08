/**
 * Roles — named bundles of capabilities, and nothing more.
 *
 * A role has no powers of its own. It cannot be checked, it does not appear in
 * a guard, and no code branches on it. That is the whole idea: when somebody
 * asks "can the warehouse see margin?", the answer is in one table instead of
 * spread across every `if (user.role === 'warehouse')` in the codebase.
 *
 * It also makes the common request cheap. "Give this one salesperson cost
 * visibility in the product card" is a per-user grant, not a new role, not a
 * code change, and not a widening of every salesperson's access.
 */
import type { Capability } from './capabilities.js';

export const ROLES = ['admin', 'ops', 'sales', 'purchasing', 'warehouse', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_CAPABILITIES: Readonly<Record<Role, readonly Capability[]>> = {
  admin: [
    'view:orders', 'view:customers', 'view:purchasing', 'view:market', 'view:reports', 'view:admin',
    'order:create', 'order:approve', 'order:cancel', 'customer:edit', 'user:manage',
    'field:cost', 'field:margin', 'field:supplier', 'field:contact_pii',
  ],

  ops: [
    'view:orders', 'view:customers', 'view:purchasing', 'view:reports',
    'order:create', 'order:approve', 'order:cancel', 'customer:edit',
    'field:cost', 'field:margin',
    // Not field:supplier. Operations needs to know what something cost us;
    // it does not need to know who we buy it from.
  ],

  sales: [
    'view:orders', 'view:customers', 'view:market', 'view:reports',
    'order:create', 'customer:edit',
    'field:contact_pii',
    // Not field:cost or field:margin — a salesperson who can see margin can
    // discount to the floor. Note they DO get view:market without
    // field:supplier: the board shows them the shape of the market without
    // naming the suppliers.
  ],

  purchasing: [
    'view:orders', 'view:purchasing', 'view:market', 'view:reports',
    'field:cost', 'field:margin', 'field:supplier',
  ],

  warehouse: [
    'view:orders',
    // Deliberately bare. The warehouse app shows what to pick and where it
    // goes. It receives no cost, no margin, no supplier and no customer
    // contact details — and because masking is on output, it never receives
    // those bytes at all.
  ],

  viewer: ['view:orders', 'view:customers', 'view:reports'],
};

/**
 * The caller's effective rights: their role's bundle, plus any per-user
 * grants, minus any per-user revocations.
 *
 * Revocation is applied last and wins. "This person must not see margin" is a
 * statement someone will eventually need to make about a user whose role
 * otherwise includes it, and the alternative is inventing a near-duplicate
 * role every time it happens.
 */
export function effectiveCapabilities(principal: {
  role: Role;
  granted?: readonly Capability[];
  revoked?: readonly Capability[];
}): Set<Capability> {
  const caps = new Set<Capability>(ROLE_CAPABILITIES[principal.role]);
  for (const c of principal.granted ?? []) caps.add(c);
  for (const c of principal.revoked ?? []) caps.delete(c);
  return caps;
}
