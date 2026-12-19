/**
 * Routes.
 *
 * One canonical, untranslated route set. `/catalog/ingredients` stays English
 * and the labels translate, because a localised path would make every
 * bookmark locale-bound and send a link shared between two people to the
 * wrong place. Translated slugs earn their complexity through public SEO,
 * which an authenticated admin app does not have.
 *
 * A module owns its routes and exports them; adding one touches that module
 * and the array below, which is the property that keeps Slices 1-4 from being
 * four rewrites of the same plumbing.
 */

import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  Outlet,
  type Router,
} from "@tanstack/react-router";

import { LoginPage } from "@/auth/LoginPage";
import { RequireSession } from "@/auth/RequireSession";
import { ForbiddenPage } from "@/pages/ForbiddenPage";
import { IngredientsRoutePage } from "@/pages/IngredientsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { AppShell } from "@/shell/AppShell";

const rootRoute = createRootRoute({
  component: Outlet,
  // A 404 still renders inside the shell, so the navigation that gets the
  // user out of it is on screen.
  notFoundComponent: () => (
    <RequireSession>
      <AppShell />
    </RequireSession>
  ),
});

/** Public: the one route that must work without a session. */
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
});

/** Everything else lives behind the session gate and inside the shell. */
const shellRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "shell",
  component: () => (
    <RequireSession>
      <AppShell />
    </RequireSession>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/",
  // There is no dashboard yet, and an empty landing page is worse than
  // arriving somewhere useful. When Slice 1 adds one, this redirect goes.
  beforeLoad: () => {
    // TanStack signals a redirect by throwing a Redirect object, which is not
    // an Error. That is the library's control flow, not a thrown failure.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw redirect({ to: "/catalog/ingredients", replace: true });
  },
});

const ingredientsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/catalog/ingredients",
  component: IngredientsRoutePage,
});

const forbiddenRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/403",
  component: ForbiddenPage,
});

const notFoundRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "$",
  component: NotFoundPage,
});

export const routeTree = rootRoute.addChildren([
  loginRoute,
  shellRoute.addChildren([indexRoute, ingredientsRoute, forbiddenRoute, notFoundRoute]),
]);

export function createAppRouter(): Router<typeof routeTree, "never", boolean> {
  return createRouter({ routeTree, defaultPreload: "intent" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
