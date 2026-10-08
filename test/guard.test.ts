import { describe, it, expect } from 'vitest';
import { buildServer } from '../src/api/server.js';
import { CAPABILITIES, isCapability, parseCapabilities } from '../src/contract/capabilities.js';
import { ROLE_CAPABILITIES, ROLES, effectiveCapabilities } from '../src/contract/roles.js';
import { guardedRoutes } from '../src/contract/nav.js';

const as = (id: number) => ({ 'x-demo-user-id': String(id) });

describe('route guards check capabilities, not roles', () => {
  it('refuses a route the caller has no capability for, and names the capability', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/api/market', headers: as(5) });

    expect(res.statusCode).toBe(403);
    // A generic "Forbidden" turns every permission question into a debugging
    // session; the message says exactly what is missing.
    expect(res.json().error).toContain('view:market');
    await app.close();
  });

  it('refuses an unauthenticated request', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/api/orders' });
    expect(res.statusCode).toBe(403);
    await app.close();
  });

  it('gates an action separately from the screen that shows it', async () => {
    const app = buildServer();
    // Sales can see orders but cannot approve them.
    expect((await app.inject({ method: 'GET', url: '/api/orders', headers: as(3) })).statusCode).toBe(200);
    const approve = await app.inject({ method: 'POST', url: '/api/orders/1/approve', headers: as(3) });
    expect(approve.statusCode).toBe(403);
    expect(approve.json().error).toContain('order:approve');
    await app.close();
  });

  it('lets a capability be granted to one screen without the rest of its section', async () => {
    const app = buildServer();
    // Sales holds view:market but NOT view:purchasing.
    expect((await app.inject({ method: 'GET', url: '/api/market', headers: as(3) })).statusCode).toBe(200);
    await app.close();
  });

  it('never branches on the role name anywhere in the API', async () => {
    const source = await import('node:fs/promises')
      .then(fs => fs.readFile(new URL('../src/api/server.ts', import.meta.url), 'utf8'));
    // The guard rail for the whole design: if this appears, the abstraction
    // has leaked and the role matrix has stopped being the single source.
    expect(source).not.toMatch(/principal\.role\s*===/);
    expect(source).not.toMatch(/role\s*===\s*['"]/);
  });
});

describe('the capability vocabulary is closed', () => {
  it('rejects an unknown capability loudly instead of filtering it out', () => {
    expect(() => parseCapabilities(['view:orders', 'view:nonsense']))
      .toThrow(/Unknown capabilities: view:nonsense/);
  });

  it('accepts a valid list', () => {
    expect(parseCapabilities(['view:orders', 'field:cost'])).toEqual(['view:orders', 'field:cost']);
  });

  it('every capability a role grants exists in the vocabulary', () => {
    for (const role of ROLES) {
      for (const cap of ROLE_CAPABILITIES[role]) {
        expect(isCapability(cap), `${role} grants unknown ${cap}`).toBe(true);
      }
    }
  });

  it('every nav route is guarded by a real capability', () => {
    // A screen reachable without a capability behind it is a screen with no
    // guard at all.
    for (const route of guardedRoutes()) {
      expect(isCapability(route.requires), `${route.path} has no real guard`).toBe(true);
    }
  });

  it('has no unused capability — each one is granted by at least one role', () => {
    const granted = new Set(ROLES.flatMap(r => [...ROLE_CAPABILITIES[r]]));
    const orphans = CAPABILITIES.filter(c => !granted.has(c));
    // An orphan is usually a rename that was only half-applied.
    expect(orphans).toEqual([]);
  });
});

describe('role bundles', () => {
  it('gives the warehouse role nothing beyond seeing orders', () => {
    const caps = effectiveCapabilities({ role: 'warehouse' });
    expect([...caps]).toEqual(['view:orders']);
  });

  it('does not give sales cost or margin', () => {
    const caps = effectiveCapabilities({ role: 'sales' });
    expect(caps.has('field:cost')).toBe(false);
    expect(caps.has('field:margin')).toBe(false);
  });

  it('does not give ops the supplier right even though it has cost and margin', () => {
    const caps = effectiveCapabilities({ role: 'ops' });
    expect(caps.has('field:cost')).toBe(true);
    expect(caps.has('field:supplier')).toBe(false);
  });

  it('applies revocation after grant, so revocation wins', () => {
    const caps = effectiveCapabilities({
      role: 'ops', granted: ['field:supplier'], revoked: ['field:supplier', 'field:margin'],
    });
    expect(caps.has('field:supplier')).toBe(false);
    expect(caps.has('field:margin')).toBe(false);
  });
});
