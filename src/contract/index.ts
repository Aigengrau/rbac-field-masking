/**
 * The contract.
 *
 * In a real deployment this directory is a published package (`@app/contract`)
 * that the API and the web client both depend on. That is the point of the
 * shape: the capability vocabulary, the role matrix, the masking registry and
 * the nav model exist exactly once, and the frontend types against the same
 * source the server enforces.
 *
 * It is kept in one repository here so the project clones and runs in one
 * step. The import boundary is still real — nothing under `src/api` is
 * imported from this directory.
 */
export {
  CAPABILITIES, isCapability, parseCapabilities, type Capability,
} from './capabilities.js';

export {
  ROLES, ROLE_CAPABILITIES, effectiveCapabilities, type Role,
} from './roles.js';

export {
  FIELD_CAPABILITY, maskObject, maskedKeysFor, type Masker,
} from './masking.js';

export { NAV, navFor, guardedRoutes, type NavItem } from './nav.js';

export { UNSCOPED, scopePredicate, type Scope } from './scope.js';
