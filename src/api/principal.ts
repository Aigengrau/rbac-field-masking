/**
 * The caller.
 *
 * Built on the server from the session, never from anything the client sends.
 * The capability set is computed here, once per request, and is the only thing
 * downstream code consults — no handler sees the role name.
 */
import {
  effectiveCapabilities, type Capability, type Role, type Scope,
} from '../contract/index.js';

export interface Principal {
  userId: number;
  role: Role;
  capabilities: ReadonlySet<Capability>;
  scope: Scope;
  can(capability: Capability): boolean;
}

export interface UserRecord {
  id: number;
  role: Role;
  granted?: readonly Capability[];
  revoked?: readonly Capability[];
  companyIds: readonly number[];
  regionIds?: readonly number[];
}

export function principalFor(user: UserRecord): Principal {
  const capabilities = effectiveCapabilities(user);
  return {
    userId: user.id,
    role: user.role,
    capabilities,
    scope: { companyIds: user.companyIds, regionIds: user.regionIds },
    can: (capability) => capabilities.has(capability),
  };
}

/** The fallback for an unauthenticated request: no rights, no scope. Defined
 *  explicitly so "no principal" can never be mistaken for "not yet checked". */
export const ANONYMOUS: Principal = {
  userId: 0,
  role: 'viewer',
  capabilities: new Set(),
  scope: { companyIds: [] },
  can: () => false,
};
