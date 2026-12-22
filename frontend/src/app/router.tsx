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

import { ForgotPasswordPage } from "@/auth/ForgotPasswordPage";
import { LoginPage } from "@/auth/LoginPage";
import { RequireSession } from "@/auth/RequireSession";
import { ResetPasswordPage } from "@/auth/ResetPasswordPage";
import { ForbiddenPage } from "@/pages/ForbiddenPage";
import { IngredientsPage } from "@/pages/IngredientsPage";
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

/**
 * Public: the routes that must work without a session.
 *
 * All three are outside `shellRoute` rather than guarded inside it. Someone
 * following a reset link has by definition forgotten how to get a session,
 * and the gate would bounce them to /login before the key was ever read.
 */
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/forgot-password",
  component: ForgotPasswordPage,
});

/**
 * The key is a path parameter because that is the shape allauth puts in the
 * email (`HEADLESS_FRONTEND_URLS`), and because a key in a query string ends
 * up in more logs and referrers than one in a path does.
 */
const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password/$key",
  component: function ResetPasswordRoute() {
    const { key } = resetPasswordRoute.useParams();

    return <ResetPasswordPage resetKey={key} />;
  },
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

/**
 * The page number lives in the URL, so a page is linkable and the back button
 * steps through pages.
 *
 * Page 1 is written as no parameter at all rather than `?page=1`: it is the
 * default, and a bare `/catalog/ingredients` should not redirect to a longer
 * URL that means the same thing. Anything unparseable or out of range falls
 * back to the default instead of throwing -- a hand-edited URL should not
 * blank the screen.
 */
function validatePage(search: Record<string, unknown>): { page?: number } {
  const parsed = Number(search.page);
  // `page: undefined`, not an empty object: a route's search is merged with
  // what it inherits from its ancestors, so omitting the key leaves the raw
  // `?page=abc` from the URL in place instead of replacing it.
  return { page: Number.isInteger(parsed) && parsed > 1 ? parsed : undefined };
}

const ingredientsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/catalog/ingredients",
  validateSearch: validatePage,
  component: function IngredientsRoute() {
    const { page } = ingredientsRoute.useSearch();
    const navigate = ingredientsRoute.useNavigate();

    return (
      <IngredientsPage
        page={page ?? 1}
        onPageChange={(next) => void navigate({ search: { page: next > 1 ? next : undefined } })}
      />
    );
  },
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
  forgotPasswordRoute,
  resetPasswordRoute,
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
