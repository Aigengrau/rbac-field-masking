/**
 * Synthetic demo data.
 *
 * Every row carries at least one guarded field, so any response is a useful
 * demonstration of masking. A customer has `full_name` AND a supplier has
 * `supplier_full_name` on purpose — that pair is the naming trap documented
 * in masking.ts, and `masking.test.ts` asserts the customer's own name
 * survives for a caller who cannot see suppliers.
 */
import type { UserRecord } from './principal.js';

export const ORDERS = [
  {
    id: 1, company_id: 1, region_id: 10, sku: 'SKU-100', quantity: 10,
    sell_price: '39.90', currency: 'EUR',
    cost: '24.10', margin: '15.80', margin_pct: '39.6',
    supplier_name: 'NW', supplier_full_name: 'Northern Wholesale GmbH', supplier_price: '23.40',
    market_min: '37.50',
  },
  {
    id: 2, company_id: 1, region_id: 10, sku: 'SKU-102', quantity: 4,
    sell_price: '89.00', currency: 'EUR',
    cost: '61.00', margin: '28.00', margin_pct: '31.5',
    supplier_name: 'AL', supplier_full_name: 'Alpine Logistics AG', supplier_price: '60.00',
    market_min: '86.00',
  },
  {
    id: 3, company_id: 2, region_id: 20, sku: 'SKU-104', quantity: 25,
    sell_price: '24.00', currency: 'USD',
    cost: '14.50', margin: '9.50', margin_pct: '39.6',
    supplier_name: 'PT', supplier_full_name: 'Pacific Trading Co', supplier_price: '14.00',
    market_min: '22.80',
  },
];

export const CUSTOMERS = [
  {
    id: 1, company_id: 1, code: 'CUST-0001',
    // `full_name` is NOT masked — it is the customer's own name.
    full_name: 'Northwind Supplies Ltd',
    country: 'DE',
    contact_email: 'buyer@northwind.test',
    contact_phone: '+49 30 000000',
  },
  {
    id: 2, company_id: 2, code: 'CUST-0002',
    full_name: 'Meridian Retail SARL',
    country: 'FR',
    contact_email: 'achats@meridian.test',
    contact_phone: '+33 1 000000',
  },
];

export const DEMO_USERS: UserRecord[] = [
  { id: 1, role: 'admin', companyIds: [1, 2] },
  { id: 2, role: 'ops', companyIds: [1, 2] },
  { id: 3, role: 'sales', companyIds: [1] },
  { id: 4, role: 'purchasing', companyIds: [1, 2] },
  { id: 5, role: 'warehouse', companyIds: [1] },

  // A salesperson given cost visibility by name, without a new role and
  // without widening every salesperson's access.
  { id: 6, role: 'sales', companyIds: [1], granted: ['field:cost'] },

  // An ops user whose margin visibility has been revoked by name. Revocation
  // wins over the role bundle.
  { id: 7, role: 'ops', companyIds: [1], revoked: ['field:margin'] },

  // Region-scoped: holds view:market, but covers one region only. Scope, not
  // permission — they reach the screen and see a subset.
  { id: 8, role: 'purchasing', companyIds: [1, 2], regionIds: [10] },

  // Holds view:market and covers no region at all: an empty board, not a 403.
  { id: 9, role: 'sales', companyIds: [1], regionIds: [] },
];
