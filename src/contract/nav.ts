/**
 * Navigation, derived from capabilities.
 *
 * The nav is not a separate list that happens to agree with the permissions.
 * It is generated from them, so the two cannot drift. The bug this prevents is
 * the ordinary one: a new screen is added, the route guard is set correctly,
 * and the menu entry is left visible to everyone — so users click through to a
 * 403 and file a ticket. Or the reverse, which is worse: the guard is forgotten
 * and the menu is the only thing hiding the screen.
 */
import type { Capability } from './capabilities.js';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  /** The capability that reveals this item AND guards its route. One source. */
  requires: Capability;
  children?: NavItem[];
}

export const NAV: readonly NavItem[] = [
  { id: 'orders', label: 'Orders', path: '/orders', requires: 'view:orders' },
  { id: 'customers', label: 'Customers', path: '/customers', requires: 'view:customers' },
  {
    id: 'purchasing', label: 'Purchasing', path: '/purchasing', requires: 'view:purchasing',
    children: [
      { id: 'stock', label: 'Stock management', path: '/purchasing/stock', requires: 'view:purchasing' },
      // Lives under Purchasing in the menu but is gated by its own capability,
      // so sales can be given this one board without the rest of the section.
      { id: 'market', label: 'Market analysis', path: '/purchasing/market', requires: 'view:market' },
    ],
  },
  { id: 'reports', label: 'Reports', path: '/reports', requires: 'view:reports' },
  { id: 'admin', label: 'Administration', path: '/admin', requires: 'view:admin' },
];

/**
 * Filters the nav for a caller.
 *
 * A parent whose own capability is missing is still kept when any child is
 * visible — that is what lets a salesperson reach "Market analysis" through
 * the Purchasing menu without holding `view:purchasing`. The parent then
 * renders as a label rather than a link, since its own path is still guarded.
 */
export function navFor(capabilities: ReadonlySet<Capability>): NavItem[] {
  const filter = (items: readonly NavItem[]): NavItem[] =>
    items.flatMap(item => {
      const children = item.children ? filter(item.children) : undefined;
      const self = capabilities.has(item.requires);
      if (!self && !children?.length) return [];
      return [{
        ...item,
        ...(children?.length ? { children } : {}),
        ...(self ? {} : { path: '' }),
      }];
    });
  return filter(NAV);
}

/** Every route the nav can reach, with its guard — used by a test that proves
 *  no screen is reachable without a capability behind it. */
export function guardedRoutes(): { path: string; requires: Capability }[] {
  const out: { path: string; requires: Capability }[] = [];
  const walk = (items: readonly NavItem[]) => {
    for (const i of items) {
      if (i.path) out.push({ path: i.path, requires: i.requires });
      if (i.children) walk(i.children);
    }
  };
  walk(NAV);
  return out;
}
