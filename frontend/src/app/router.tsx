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
  Outlet,
  type Router,
} from "@tanstack/react-router";

import { ForgotPasswordPage } from "@/auth/ForgotPasswordPage";
import { LoginPage } from "@/auth/LoginPage";
import { RequireSession } from "@/auth/RequireSession";
import { ResetPasswordPage } from "@/auth/ResetPasswordPage";
import { BrandsPage } from "@/pages/catalog/BrandsPage";
import { CategoriesPage } from "@/pages/catalog/CategoriesPage";
import { CustomersPage } from "@/pages/customers/CustomersPage";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { ForbiddenPage } from "@/pages/ForbiddenPage";
import { IngredientsPage, type IngredientsView } from "@/pages/IngredientsPage";
import { CountsPage } from "@/pages/inventory/CountsPage";
import { ReceiptsPage } from "@/pages/inventory/ReceiptsPage";
import { StockPage } from "@/pages/inventory/StockPage";
import { WastePage } from "@/pages/inventory/WastePage";
import { KitchenPage } from "@/pages/kitchen/KitchenPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { OrdersPage } from "@/pages/orders/OrdersPage";
import { RegisterPage } from "@/pages/pos/RegisterPage";
import { ReportsPage } from "@/pages/reports/ReportsPage";
import { TablesPage } from "@/pages/tables/TablesPage";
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
  component: DashboardPage,
});

/**
 * The service screens.
 *
 * Each runs on placeholder data until its backend exists, and each says so on
 * screen (see `routeMeta.ts`). They are routed rather than hidden because the
 * shape of the application -- what exists, where it sits, how you get to it --
 * is the thing being built here.
 *
 * None of them is permission-gated, deliberately: the server enforces nothing
 * for them yet, and a client-side gate on a codename the API does not check
 * would be a security story that is not true.
 */
const registerRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/pos",
  component: RegisterPage,
});

const ordersRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/orders",
  component: OrdersPage,
});

const kitchenRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/kitchen",
  component: KitchenPage,
});

const tablesRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/tables",
  component: TablesPage,
});

const customersRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/customers",
  component: CustomersPage,
});

const reportsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/reports",
  component: ReportsPage,
});

/**
 * Every list control lives in the URL, so a filtered, sorted view is linkable
 * and survives a reload.
 *
 * A default is written as no parameter at all rather than spelled out: page 1
 * is `?` not `?page=1`, and a bare `/catalog/ingredients` should not redirect
 * to a longer URL that means the same thing. Anything unparseable falls back
 * to the default instead of throwing -- a hand-edited URL should not blank
 * the screen.
 *
 * Shared by both catalogue lists, because "what the URL may carry" is one
 * rule, not one per screen.
 */
interface ListSearch {
  page?: number;
  search?: string;
  category?: string;
  status?: string;
  ordering?: string;
}

/** `undefined`, never an empty object: a route's search is merged with what it
 * inherits, so omitting a key leaves the raw `?page=abc` in place instead of
 * replacing it. */
function validateListSearch(raw: Record<string, unknown>): ListSearch {
  const page = Number(raw.page);
  const text = (value: unknown): string | undefined => {
    const asString = typeof value === "string" ? value.trim() : "";
    return asString === "" ? undefined : asString;
  };
  const status = text(raw.status);

  return {
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    search: text(raw.search),
    // A category is an id. A hand-typed `?category=abc` is dropped rather than
    // sent on to the API, which would answer 400 for something the user cannot
    // see or fix.
    // The router parses `?category=3` into a number, so both forms arrive.
    category: /^\d+$/.test(
      typeof raw.category === "number" ? String(raw.category) : (text(raw.category) ?? ""),
    )
      ? String(raw.category)
      : undefined,
    status: status === "active" || status === "inactive" ? status : undefined,
    ordering: text(raw.ordering),
  };
}

/** The URL's optional keys, widened into the shape a page component wants. */
function toView(search: ListSearch): IngredientsView {
  return {
    page: search.page ?? 1,
    search: search.search ?? "",
    category: search.category ?? "",
    status: search.status ?? "",
    ordering: search.ordering ?? "",
  };
}

/** Blank back to `undefined`, so a cleared filter leaves the URL clean. */
function toSearch(view: IngredientsView): ListSearch {
  return {
    page: view.page > 1 ? view.page : undefined,
    search: view.search === "" ? undefined : view.search,
    category: view.category === "" ? undefined : view.category,
    status: view.status === "" ? undefined : view.status,
    ordering: view.ordering === "" ? undefined : view.ordering,
  };
}

const ingredientsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/catalog/ingredients",
  validateSearch: validateListSearch,
  component: function IngredientsRoute() {
    const search = ingredientsRoute.useSearch();
    const navigate = ingredientsRoute.useNavigate();
    const view = toView(search);

    return (
      <IngredientsPage
        view={view}
        onViewChange={(next) => void navigate({ search: toSearch({ ...view, ...next }) })}
      />
    );
  },
});

const categoriesRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/catalog/categories",
  validateSearch: validateListSearch,
  component: function CategoriesRoute() {
    const search = categoriesRoute.useSearch();
    const navigate = categoriesRoute.useNavigate();
    const view = toView(search);

    return (
      <CategoriesPage
        page={view.page}
        search={view.search}
        onPageChange={(page) => void navigate({ search: toSearch({ ...view, page }) })}
        onSearchChange={(text) =>
          void navigate({ search: toSearch({ ...view, search: text, page: 1 }) })
        }
      />
    );
  },
});

const brandsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/catalog/brands",
  validateSearch: validateListSearch,
  component: function BrandsRoute() {
    const search = brandsRoute.useSearch();
    const navigate = brandsRoute.useNavigate();
    const view = toView(search);

    return (
      <BrandsPage
        page={view.page}
        search={view.search}
        onPageChange={(page) => void navigate({ search: toSearch({ ...view, page }) })}
        onSearchChange={(text) =>
          void navigate({ search: toSearch({ ...view, search: text, page: 1 }) })
        }
      />
    );
  },
});

const stockRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/inventory/stock",
  component: StockPage,
});

const receiptsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/inventory/receipts",
  component: ReceiptsPage,
});

const wasteRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/inventory/waste",
  component: WastePage,
});

const countsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/inventory/counts",
  component: CountsPage,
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
  shellRoute.addChildren([
    indexRoute,
    registerRoute,
    ordersRoute,
    kitchenRoute,
    tablesRoute,
    customersRoute,
    reportsRoute,
    ingredientsRoute,
    categoriesRoute,
    brandsRoute,
    stockRoute,
    receiptsRoute,
    wasteRoute,
    countsRoute,
    forbiddenRoute,
    notFoundRoute,
  ]),
]);

export function createAppRouter(): Router<typeof routeTree, "never", boolean> {
  return createRouter({ routeTree, defaultPreload: "intent" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
