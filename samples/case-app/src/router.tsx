import {
  createRootRoute,
  createRoute,
  createRouter,
  parseSearchWith,
  retainSearchParams,
  stringifySearchWith,
} from '@tanstack/react-router';
import { getAppBase } from '@uipath/uipath-typescript';
import App from '@/App';
import { Dashboard } from '@/pages/Dashboard';
import { CasesList } from '@/pages/CasesList';
import { CaseDetail } from '@/pages/CaseDetail';
import { ActionsPage } from '@/pages/ActionsPage';
import { Analytics } from '@/pages/Analytics';
import { Settings } from '@/pages/Settings';

/**
 * Query params the app is configured by. Every in-app link carries them over,
 * so a link or a reload keeps the same configuration. Both stay optional with
 * no default: a default would let the router drop the key from the URL.
 */
type AppSearch = { tenant?: string; version?: string };
const RETAINED = ['tenant', 'version'] as const;

const rootRoute = createRootRoute({
  validateSearch: (search: Record<string, unknown>): AppSearch => {
    const out: AppSearch = {};
    for (const key of RETAINED) {
      const value = search[key];
      if (value !== undefined && value !== null && value !== '') out[key] = String(value);
    }
    return out;
  },
  search: { middlewares: [retainSearchParams([...RETAINED])] },
  component: App,
  notFoundComponent: Dashboard,
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: Dashboard }),
  createRoute({ getParentRoute: () => rootRoute, path: '/cases', component: CasesList }),
  createRoute({ getParentRoute: () => rootRoute, path: '/cases/$folderKey/$instanceId', component: CaseDetail }),
  createRoute({ getParentRoute: () => rootRoute, path: '/actions', component: ActionsPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/analytics', component: Analytics }),
  createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: Settings }),
]);

export const router = createRouter({
  routeTree,
  basepath: getAppBase(),
  // Plain query strings: keep `?tenant=123` as written instead of JSON-encoding it.
  parseSearch: parseSearchWith((value) => value),
  stringifySearch: stringifySearchWith((value) => String(value)),
});

// Lets TypeScript check every Link, navigate and useParams against the routes above.
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
