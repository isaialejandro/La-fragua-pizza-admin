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

import { INGREDIENT_LIST, ORDER_LIST, SALE_PRODUCT_LIST, STOCK_LIST } from "@/lib/listSpecs";
import { toListSearch, toListView, type ListSearch as DataListSearch } from "@/lib/listState";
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
import { CostingPage } from "@/pages/costing/CostingPage";
import { CategoriesPage } from "@/pages/catalog/CategoriesPage";
import { CustomersPage } from "@/pages/customers/CustomersPage";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { ForbiddenPage } from "@/pages/ForbiddenPage";
import { IngredientsPage } from "@/pages/IngredientsPage";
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
 * The register and orders are real. Kitchen, tables and the rest run on
 * placeholder data until their backend exists, and each says so on screen (see
 * `routeMeta.ts`).
 *
 * Those previews are not permission-gated, deliberately: the server enforces
 * nothing for them yet, and a client-side gate on a codename the API does not
 * check would be a security story that is not true.
 */
const registerRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/pos",
  component: RegisterPage,
});

const ordersRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/orders",
  validateSearch: (raw: Record<string, unknown>): DataListSearch =>
    toListSearch(toListView(raw, ORDER_LIST)),
  component: function OrdersRoute() {
    const view = toListView(ordersRoute.useSearch(), ORDER_LIST);
    const navigate = ordersRoute.useNavigate();

    return (
      <OrdersPage
        view={view}
        onViewChange={(change) => void navigate({ search: toListSearch({ ...view, ...change }) })}
      />
    );
  },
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

const costingRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/costing",
  validateSearch: (raw: Record<string, unknown>): DataListSearch =>
    toListSearch(toListView(raw, SALE_PRODUCT_LIST)),
  component: function CostingRoute() {
    const view = toListView(costingRoute.useSearch(), SALE_PRODUCT_LIST);
    const navigate = costingRoute.useNavigate();

    return (
      <CostingPage
        view={view}
        onViewChange={(change) => void navigate({ search: toListSearch({ ...view, ...change }) })}
      />
    );
  },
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
 * Categories and brands only; the lists on `DataList` use lib/listState.ts.
 */
interface ListSearch {
  page?: number;
  search?: string;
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

  return {
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    search: text(raw.search),
  };
}

/** The URL's optional keys, widened into the shape a page component wants. */
function toView(search: ListSearch): { page: number; search: string } {
  return { page: search.page ?? 1, search: search.search ?? "" };
}

/** Blank back to `undefined`, so a cleared search leaves the URL clean. */
function toSearch(view: { page: number; search: string }): ListSearch {
  return {
    page: view.page > 1 ? view.page : undefined,
    search: view.search === "" ? undefined : view.search,
  };
}

const ingredientsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/catalog/ingredients",
  validateSearch: (raw: Record<string, unknown>): DataListSearch =>
    toListSearch(toListView(raw, INGREDIENT_LIST)),
  component: function IngredientsRoute() {
    const view = toListView(ingredientsRoute.useSearch(), INGREDIENT_LIST);
    const navigate = ingredientsRoute.useNavigate();

    return (
      <IngredientsPage
        view={view}
        onViewChange={(change) => void navigate({ search: toListSearch({ ...view, ...change }) })}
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
  validateSearch: (raw: Record<string, unknown>): DataListSearch =>
    toListSearch(toListView(raw, STOCK_LIST)),
  component: function StockRoute() {
    const view = toListView(stockRoute.useSearch(), STOCK_LIST);
    const navigate = stockRoute.useNavigate();

    return (
      <StockPage
        view={view}
        onViewChange={(change) => void navigate({ search: toListSearch({ ...view, ...change }) })}
      />
    );
  },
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
    costingRoute,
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
