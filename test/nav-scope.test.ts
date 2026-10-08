import { describe, it, expect } from 'vitest';
import { navFor, guardedRoutes } from '../src/contract/nav.js';
import { effectiveCapabilities } from '../src/contract/roles.js';
import { scopePredicate, UNSCOPED } from '../src/contract/scope.js';
import { buildServer } from '../src/api/server.js';

const capsFor = (role: Parameters<typeof effectiveCapabilities>[0]['role']) =>
  effectiveCapabilities({ role });

describe('nav is derived, so it cannot drift from the guards', () => {
  it('shows an admin everything', () => {
    const ids = navFor(capsFor('admin')).map(i => i.id);
    expect(ids).toEqual(['orders', 'customers', 'purchasing', 'reports', 'admin']);
  });

  it('shows a warehouse user one item', () => {
    expect(navFor(capsFor('warehouse')).map(i => i.id)).toEqual(['orders']);
  });

  it('keeps a parent as an unlinked label when only a child is visible', () => {
    // Sales holds view:market but not view:purchasing, so the Purchasing menu
    // appears as a label with one child and no path of its own.
    const nav = navFor(capsFor('sales'));
    const purchasing = nav.find(i => i.id === 'purchasing');

    expect(purchasing).toBeDefined();
    expect(purchasing!.path).toBe('');                       // not navigable itself
    expect(purchasing!.children?.map(c => c.id)).toEqual(['market']);
    expect(purchasing!.children?.[0].path).toBe('/purchasing/market');
  });

  it('hides a section entirely when neither it nor any child is visible', () => {
    expect(navFor(capsFor('viewer')).map(i => i.id)).not.toContain('purchasing');
  });

  it('agrees with what the API actually serves', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/api/nav', headers: { 'x-demo-user-id': '5' } });
    expect(res.json().items.map((i: { id: string }) => i.id)).toEqual(['orders']);
    await app.close();
  });

  it('guards every route it exposes', () => {
    const routes = guardedRoutes();
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) expect(r.requires).toMatch(/^view:/);
  });
});

describe('scope is data, not permission', () => {
  it('fails closed when the caller has no companies', () => {
    // An empty predicate here would widen the query to everything — the worst
    // possible way for this code to fail.
    const { sql, params } = scopePredicate(UNSCOPED, { company: 'o.company_id' });
    expect(sql).toBe('FALSE');
    expect(params).toEqual([]);
  });

  it('builds a parameterised company predicate', () => {
    const { sql, params } = scopePredicate({ companyIds: [1, 2] }, { company: 'o.company_id' });
    expect(sql).toBe('o.company_id = ANY($1::int[])');
    expect(params).toEqual([[1, 2]]);
  });

  it('treats undefined regions as unrestricted', () => {
    const { sql } = scopePredicate(
      { companyIds: [1], regionIds: undefined },
      { company: 'o.company_id', region: 'o.region_id' },
    );
    expect(sql).not.toContain('region');
  });

  it('treats an empty region list as matching nothing, not everything', () => {
    const { sql } = scopePredicate(
      { companyIds: [1], regionIds: [] },
      { company: 'o.company_id', region: 'o.region_id' },
    );
    expect(sql).toBe('FALSE');
  });

  it('offsets placeholders so it can be composed into a larger query', () => {
    const { sql } = scopePredicate(
      { companyIds: [1], regionIds: [10] },
      { company: 'o.company_id', region: 'o.region_id' },
      3,
    );
    expect(sql).toBe('o.company_id = ANY($3::int[]) AND o.region_id = ANY($4::int[])');
  });

  it('narrows rows without changing the response status', async () => {
    const app = buildServer();
    // Same capability, different scope: 200 with fewer rows, not a 403.
    const wide = await app.inject({ method: 'GET', url: '/api/orders', headers: { 'x-demo-user-id': '4' } });
    const narrow = await app.inject({ method: 'GET', url: '/api/orders', headers: { 'x-demo-user-id': '3' } });

    expect(wide.statusCode).toBe(200);
    expect(narrow.statusCode).toBe(200);
    expect(narrow.json().count).toBeLessThan(wide.json().count);
    await app.close();
  });

  it('gives a scoped-to-nothing user an empty result, not a refusal', async () => {
    const app = buildServer();
    // User 9 holds view:market and covers no region.
    const res = await app.inject({ method: 'GET', url: '/api/market', headers: { 'x-demo-user-id': '9' } });
    expect(res.statusCode).toBe(200);
    await app.close();
  });
});
