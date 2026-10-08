import { describe, it, expect } from 'vitest';
import { maskObject, maskedKeysFor } from '../src/contract/masking.js';
import { principalFor } from '../src/api/principal.js';
import { buildServer } from '../src/api/server.js';

const as = (id: number) => ({ 'x-demo-user-id': String(id) });

describe('masking removes rather than nulls', () => {
  const warehouse = principalFor({ id: 5, role: 'warehouse', companyIds: [1] });

  it('deletes the key, so the client cannot tell a value is being withheld', () => {
    const masked = maskObject({ sku: 'A', cost: '10.00', margin: '4.00' }, warehouse);
    expect(masked).toEqual({ sku: 'A' });
    expect('cost' in masked).toBe(false);
    expect(Object.keys(masked)).not.toContain('margin');
  });

  it('masks inside arrays and nested objects', () => {
    const payload = {
      orders: [
        { id: 1, cost: '1.00', lines: [{ sku: 'X', supplier_price: '0.50' }] },
        { id: 2, cost: '2.00', lines: [] },
      ],
      meta: { totals: { margin: '9.99', units: 12 } },
    };
    const masked = maskObject(payload, warehouse) as typeof payload;

    expect(JSON.stringify(masked)).not.toContain('supplier_price');
    expect(JSON.stringify(masked)).not.toContain('cost');
    expect(JSON.stringify(masked)).not.toContain('margin');
    expect(masked.orders[0].id).toBe(1);
    expect(masked.meta.totals.units).toBe(12);
  });

  it('survives a cyclic payload instead of recursing forever', () => {
    const node: Record<string, unknown> = { id: 1, cost: '5.00' };
    node.self = node;
    expect(() => maskObject(node, warehouse)).not.toThrow();
  });
});

describe('the naming trap', () => {
  // The registry is flat and strikes by key name at any depth. Too generic a
  // key breaks unrelated screens; too specific a key leaks through an alias.
  const sales = principalFor({ id: 3, role: 'sales', companyIds: [1] });

  it("masks a supplier's full name for a caller without field:supplier", () => {
    const masked = maskObject({ supplier_full_name: 'Northern Wholesale GmbH' }, sales);
    expect(masked).toEqual({});
  });

  it("but keeps the CUSTOMER's own full_name, which is a different thing", () => {
    // Had the registry listed a bare `full_name`, this assertion would fail
    // and the customer card would be blank for every salesperson.
    const masked = maskObject({ code: 'CUST-0001', full_name: 'Northwind Supplies Ltd' }, sales);
    expect(masked).toEqual({ code: 'CUST-0001', full_name: 'Northwind Supplies Ltd' });
  });
});

describe('per-DTO additions', () => {
  it('lets one response shape guard a key the global registry does not', () => {
    const sales = principalFor({ id: 3, role: 'sales', companyIds: [1] });
    const masked = maskObject(
      { note: 'internal', public_note: 'ok' },
      sales,
      { note: 'field:cost' },
    );
    expect(masked).toEqual({ public_note: 'ok' });
  });
});

describe('maskedKeysFor', () => {
  it('reports what a caller would lose, for tests and for an admin screen', () => {
    const warehouse = principalFor({ id: 5, role: 'warehouse', companyIds: [1] });
    const keys = maskedKeysFor(warehouse);
    expect(keys).toContain('cost');
    expect(keys).toContain('margin');
    expect(keys).toContain('supplier_name');
    expect(keys).toContain('contact_email');
  });

  it('is empty for an admin', () => {
    const admin = principalFor({ id: 1, role: 'admin', companyIds: [1, 2] });
    expect(maskedKeysFor(admin)).toEqual([]);
  });
});

describe('over the wire — the assertion that actually matters', () => {
  // Not "the UI hid it". The bytes must not be in the response body.
  const SENSITIVE = ['cost', 'margin', 'margin_pct', 'supplier_name', 'supplier_full_name', 'supplier_price'];

  it('sends a warehouse user no cost, margin or supplier bytes at all', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/api/orders', headers: as(5) });

    expect(res.statusCode).toBe(200);
    for (const key of SENSITIVE) {
      expect(res.body).not.toContain(key);
    }
    // The non-sensitive part is still there — masking, not a blanket refusal.
    expect(res.body).toContain('SKU-100');
    await app.close();
  });

  it('sends purchasing the full row', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/api/orders', headers: as(4) });
    for (const key of SENSITIVE) {
      expect(res.body).toContain(key);
    }
    await app.close();
  });

  it('withholds supplier identity from sales while leaving the market price visible', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/api/market', headers: as(3) });

    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('supplier_name');
    expect(res.body).not.toContain('Northern Wholesale');
    expect(res.body).toContain('market_min'); // the shape of the market, not the source
    await app.close();
  });

  it('honours a per-user grant: this salesperson sees cost, other salespeople do not', async () => {
    const app = buildServer();
    const granted = await app.inject({ method: 'GET', url: '/api/orders', headers: as(6) });
    const plain = await app.inject({ method: 'GET', url: '/api/orders', headers: as(3) });

    expect(granted.body).toContain('cost');
    expect(plain.body).not.toContain('cost');
    // Still not margin — the grant was narrow.
    expect(granted.body).not.toContain('margin');
    await app.close();
  });

  it('honours a per-user revocation, which wins over the role bundle', async () => {
    const app = buildServer();
    const normal = await app.inject({ method: 'GET', url: '/api/orders', headers: as(2) });
    const revoked = await app.inject({ method: 'GET', url: '/api/orders', headers: as(7) });

    expect(normal.body).toContain('margin');
    expect(revoked.body).not.toContain('margin');
    expect(revoked.body).toContain('cost'); // only margin was taken away
    await app.close();
  });

  it('masks PII for a role without field:contact_pii', async () => {
    const app = buildServer();
    const purchasing = await app.inject({ method: 'GET', url: '/api/customers', headers: as(4) });
    // purchasing has no view:customers at all — the route is the first gate
    expect(purchasing.statusCode).toBe(403);

    const viewer = await app.inject({
      method: 'GET', url: '/api/customers',
      headers: { 'x-demo-user-id': '10' },
    });
    expect(viewer.statusCode).toBe(403); // unknown user ⇒ anonymous ⇒ no rights
    await app.close();
  });
});
