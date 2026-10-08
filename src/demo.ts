#!/usr/bin/env node
/**
 * Prints the same endpoint as seen by every role, side by side.
 *
 * This is the fastest way to understand the project: one response shape, six
 * callers, and the differences are keys that are simply absent rather than
 * values that are blanked.
 *
 *   npm run demo
 */
import { buildServer } from './api/server.js';
import { DEMO_USERS } from './api/data.js';
import { maskedKeysFor } from './contract/masking.js';
import { principalFor } from './api/principal.js';
import { navFor } from './contract/nav.js';

const LABELS: Record<number, string> = {
  1: 'admin',
  2: 'ops',
  3: 'sales',
  4: 'purchasing',
  5: 'warehouse',
  6: 'sales + granted field:cost',
  7: 'ops − revoked field:margin',
  8: 'purchasing, region 10 only',
  9: 'sales, covers no region',
};

async function main() {
  const app = buildServer();

  for (const user of DEMO_USERS) {
    const headers = { 'x-demo-user-id': String(user.id) };
    const orders = await app.inject({ method: 'GET', url: '/api/orders', headers });
    const principal = principalFor(user);

    console.log('─'.repeat(78));
    console.log(`#${user.id}  ${LABELS[user.id] ?? user.role}`);
    console.log(`  nav      : ${navFor(principal.capabilities).map(i => i.label).join(' · ') || '(nothing)'}`);
    console.log(`  scope    : companies [${user.companyIds.join(',')}]` +
      (user.regionIds ? ` regions [${user.regionIds.join(',')}]` : ' regions unrestricted'));
    console.log(`  masked   : ${maskedKeysFor(principal).join(', ') || '(nothing)'}`);

    if (orders.statusCode !== 200) {
      console.log(`  /orders  : ${orders.statusCode} ${orders.json().error}`);
      continue;
    }
    const body = orders.json() as { orders: Record<string, unknown>[]; count: number };
    const first = body.orders[0];
    console.log(`  /orders  : ${body.count} row(s)`);
    console.log(`  keys     : ${first ? Object.keys(first).join(' ') : '(no rows in scope)'}`);

    const market = await app.inject({ method: 'GET', url: '/api/market', headers });
    console.log(`  /market  : ${market.statusCode === 200 ? 'visible' : `${market.statusCode} ${market.json().error}`}`);
  }

  console.log('─'.repeat(78));
  await app.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
