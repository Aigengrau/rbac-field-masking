# rbac-field-masking

Roles are only bundles of capabilities, and sensitive fields are removed on the
way **out** — not hidden on the way in.

One endpoint, three callers, actual output from `npm run demo`:

```
#4  purchasing
  keys     : id company_id sku quantity sell_price currency cost margin margin_pct
             supplier_name supplier_full_name supplier_price market_min

#3  sales
  keys     : id company_id sku quantity sell_price currency market_min

#5  warehouse
  nav      : Orders
  keys     : id company_id sku quantity sell_price currency market_min
  /market  : 403 Forbidden: requires capability "view:market"
```

The salesperson's response does not contain a blanked `cost`. It does not
contain the key at all.

---

## Why masking belongs on the output boundary

The two tempting alternatives both fail, and they fail in the same way.

**Hide it in the UI.** The data still crosses the wire. Anyone who opens the
network tab has the margin on every product.

**Select different columns per role in each query.** Correct everywhere except
the one endpoint somebody added on a Friday — and you find out which one when
a warehouse tablet is showing supplier prices.

Masking centrally, at serialisation, inverts the default. A new endpoint is
protected without its author doing anything, and "did we ever leak margin?"
is answered by reading one function instead of auditing every query and every
component.

```ts
// src/api/server.ts — applies to every route, no route takes part
app.addHook('onSend', async (req, reply, payload) => {
  const masked = maskObject(JSON.parse(payload), req.principal, req.maskExtra);
  return JSON.stringify(masked);
});
```

Keys are **deleted, not nulled**. A `null` tells the client that a value exists
and is being withheld, which is itself a disclosure: "this order has a margin
and you may not see it" is different information from "orders have no margin
field for you."

## Nothing is gated by a role name

A role has no powers of its own — it is a named list of capabilities, and no
code branches on it. There is a test that greps the API source for
`principal.role ===` and fails if it ever appears, because the moment it does,
the role matrix has stopped being the single source of truth.

```ts
'sales': [
  'view:orders', 'view:customers', 'view:market', 'view:reports',
  'order:create', 'customer:edit', 'field:contact_pii',
  // Not field:cost or field:margin — a salesperson who can see margin
  // can discount to the floor.
],
```

What this buys you is the request that actually arrives in practice: *"give
this one salesperson cost visibility in the product card."* That is a per-user
grant — one row, no new role, no code change, and no widening of every other
salesperson's access. Revocation works the same way and is applied last, so
"this particular person must not see margin" is also expressible.

```
#6  sales + granted field:cost     → cost visible, margin still masked
#7  ops − revoked field:margin     → cost visible, margin masked
```

## The capability vocabulary is closed

`CAPABILITIES` is a const array, and the server rejects any grant not in it.
A capability renamed in code but not in the database fails loudly at boot
rather than degrading into a permission that silently never matches — which is
the version you debug six weeks later, after someone has been locked out or,
worse, after a guard has been quietly not firing.

Three invariants are asserted in tests:

- Every capability a role grants exists in the vocabulary.
- Every navigable route is guarded by a real capability.
- No capability is orphaned — each is granted by at least one role. An orphan
  is almost always a rename that was applied in one place only.

## Scope is not a permission

This is the distinction that took longest to get right and is the one most
worth stealing.

|  | Question it answers | Where it lives |
|---|---|---|
| **Capability** | May this person open this screen? | Their rights |
| **Scope** | How much do they see once they are on it? | Their record |

Model region as a permission and you need `view:market:eu`,
`view:market:apac`, `view:market:us` — then the same again for every other
scoped screen, and a migration every time the business opens a region. Model it
as data and the screen keeps one capability for ever, and opening a region is a
row.

So a user with `view:market` and no regions gets **200 with an empty board**,
not a 403. They are allowed to be there; there is just nothing in it for them.

`scopePredicate()` returns parameterised SQL and returns `FALSE` — never an
empty string — when the caller has no companies. An empty predicate would
silently widen the query to everything, which is the single worst way for this
kind of code to fail.

## One screen, two roles, one capability each

A screen shared by two roles gets its own capability rather than borrowing
another role's. Market analysis sits under the Purchasing menu but is gated by
`view:market`, so sales can be given that one board without also receiving
stock management, price-list analysis and the supplier matrix.

The navigation is **generated** from the same capabilities that guard the
routes, so the two cannot drift. A parent whose own capability is missing is
kept as an unlinked label when a child is visible — which is how a salesperson
reaches Market analysis through a Purchasing menu they cannot otherwise enter.

## The naming trap

The masking registry is flat: it strikes by key name at any depth in the
payload. That is what makes it hard to forget, and it is also the one thing
that needs care.

`supplier_full_name` is listed rather than a bare `full_name`, because
`full_name` is *also* a customer's own name — a generic entry would blank the
customer card for every user who lacks the supplier-pricing right. But the long
form must be gated by the same right as the short form, or the label becomes
the way around the mask: a code like `NW` means nothing to an outsider, while
`Northern Wholesale GmbH` is the answer to "who do they buy from?", which is
the question the mask exists to prevent.

Too generic breaks unrelated screens. Too specific leaks through an alias. Both
directions are tested.

## Running it

```bash
npm install
npm test          # 41 tests
npm run typecheck
npm run demo      # every role's view of the same endpoints, side by side
```

No database, no credentials, no services.

## Layout

```
src/contract/        the shared source of truth
  capabilities.ts    closed vocabulary
  roles.ts           bundles + per-user grant/revoke
  masking.ts         field → capability registry, maskObject()
  nav.ts             nav model, generated from capabilities
  scope.ts           scope as a WHERE clause, failing closed
src/api/
  principal.ts       the caller, assembled server-side only
  server.ts          capability guards + the onSend masking hook
```

In a real deployment `src/contract/` is a published package that the API and
the web client both depend on — that is the point of its shape: the vocabulary,
the role matrix, the masking registry and the nav model exist exactly once, and
the frontend types against the same source the server enforces. It is kept in
one repository here so this clones and runs in a single step. The import
boundary is still real: nothing under `src/api/` is imported from the contract.

## What this is not

A production system. There is no real session handling (a header stands in for
a cookie), no password storage, no audit log, no rate limiting, and the onSend
hook re-parses the serialised body rather than using a custom serialiser — at
real traffic that round trip should go. The placement of the mask matters more
here than its implementation.

MIT licensed. All data is synthetic.
