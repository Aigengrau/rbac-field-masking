/**
 * The API.
 *
 * Two mechanisms, both server-side, both derived from the contract:
 *
 *   requireCapability()  gates the route
 *   the onSend hook      masks the response body
 *
 * The hook is the part worth looking at. Masking is applied centrally on the
 * way out, so a new endpoint is protected by default — the author has to do
 * nothing to get it right, and cannot forget. Per-route masking is the
 * opposite: correct everywhere except the one handler somebody added on a
 * Friday.
 */
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { maskObject, type Capability } from '../contract/index.js';
import { principalFor, ANONYMOUS, type Principal, type UserRecord } from './principal.js';
import { DEMO_USERS, ORDERS, CUSTOMERS } from './data.js';

declare module 'fastify' {
  interface FastifyRequest {
    principal: Principal;
    /** Per-DTO additions to the masking registry, set by a route. */
    maskExtra?: Record<string, Capability>;
  }
}

export class ForbiddenError extends Error {
  readonly statusCode = 403;
  constructor(readonly capability: Capability) {
    // The message names the missing capability. A generic "Forbidden" turns
    // every permission question into a debugging session.
    super(`Forbidden: requires capability "${capability}"`);
  }
}

export function buildServer(users: UserRecord[] = DEMO_USERS): FastifyInstance {
  const app = Fastify({ logger: false });
  const byId = new Map(users.map(u => [u.id, u]));

  /**
   * Authentication. A header stands in for a session cookie so the project
   * runs with no login flow; the important property is that the principal is
   * assembled from the server's own user record, so a client cannot assert its
   * own capabilities.
   */
  app.decorateRequest('principal', null as unknown as Principal);
  app.addHook('onRequest', async (req) => {
    const id = Number(req.headers['x-demo-user-id']);
    const user = Number.isFinite(id) ? byId.get(id) : undefined;
    req.principal = user ? principalFor(user) : ANONYMOUS;
  });

  /**
   * Output masking, for every route, without the route taking part.
   *
   * Fastify serialises before onSend, so the payload is re-parsed here. In a
   * system with real traffic this belongs in a custom serialiser to avoid the
   * round trip — the placement matters more than the implementation.
   */
  app.addHook('onSend', async (req, reply, payload) => {
    if (typeof payload !== 'string' || !reply.getHeader('content-type')?.toString().includes('json')) {
      return payload;
    }
    try {
      const parsed = JSON.parse(payload);
      const masked = maskObject(parsed, req.principal, req.maskExtra ?? {});
      return JSON.stringify(masked);
    } catch {
      return payload; // not JSON after all — pass through untouched
    }
  });

  app.setErrorHandler((err: unknown, _req, reply) => {
    const status = (err as { statusCode?: number })?.statusCode ?? 500;
    const message = err instanceof Error ? err.message : 'Internal error';
    // Only our own 4xx messages are returned verbatim. A 500 reveals nothing:
    // an unexpected error's message is as likely to carry a connection string
    // as anything useful to the caller.
    reply.status(status).send({ error: status < 500 ? message : 'Internal error' });
  });

  const requireCapability = (capability: Capability) =>
    async (req: FastifyRequest) => {
      // Checks a capability, never a role name. There is no branch anywhere in
      // this file on `principal.role`.
      if (!req.principal.can(capability)) throw new ForbiddenError(capability);
    };

  // ── Routes ──────────────────────────────────────────────────────────────

  app.get('/api/me', async (req) => ({
    userId: req.principal.userId,
    role: req.principal.role,
    capabilities: [...req.principal.capabilities].sort(),
  }));

  app.get('/api/nav', async (req) => {
    const { navFor } = await import('../contract/nav.js');
    return { items: navFor(req.principal.capabilities) };
  });

  app.get('/api/orders', {
    preHandler: requireCapability('view:orders'),
  }, async (req) => {
    // Scope is a WHERE clause, not a permission. An in-memory filter stands in
    // for `scopePredicate` here; the production version is in scope.ts.
    const visible = ORDERS.filter(o => req.principal.scope.companyIds.includes(o.company_id));
    return { orders: visible, count: visible.length };
  });

  app.get('/api/customers', {
    preHandler: requireCapability('view:customers'),
  }, async (req) => {
    const visible = CUSTOMERS.filter(c => req.principal.scope.companyIds.includes(c.company_id));
    return { customers: visible };
  });

  app.get('/api/market', {
    // Its own capability — not view:purchasing. See capabilities.ts.
    preHandler: requireCapability('view:market'),
  }, async () => ({
    board: ORDERS.map(o => ({
      sku: o.sku,
      market_min: o.market_min,
      supplier_name: o.supplier_name,
      supplier_full_name: o.supplier_full_name,
    })),
  }));

  app.post('/api/orders/:id/approve', {
    preHandler: requireCapability('order:approve'),
  }, async (req) => ({ ok: true, id: (req.params as { id: string }).id }));

  return app;
}
