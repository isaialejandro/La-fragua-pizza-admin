/**
 * What each screen is called, which icon it carries, which group it belongs
 * to, and what it costs to see.
 *
 * One table, read by three things: the sidebar builds its groups from it, the
 * breadcrumb trail reads the title out of it, and each page header takes its
 * own title from it. Three copies of "Ingredientes" drift apart the first time
 * somebody renames the screen; one does not.
 *
 * `permission` is the dotted codename the **server** enforces. A screen with
 * no permission is one every signed-in user may open. `preview` marks a screen
 * whose backend does not exist yet -- it renders placeholder data behind a
 * visible badge, and deliberately carries no permission, because inventing a
 * codename the server never checks would be a security story that is not true.
 */

import type { IconName } from "@/components/icons/Icon";
import type { MessageKey } from "@/i18n/messages";

/** The sidebar's groups, in the order they appear. */
export const SECTIONS = ["operate", "inventory", "catalog", "insight"] as const;
export type Section = (typeof SECTIONS)[number];

export const SECTION_LABEL: Record<Section, MessageKey> = {
  operate: "nav.section.operate",
  inventory: "nav.section.inventory",
  catalog: "nav.section.catalog",
  insight: "nav.section.insight",
};

export interface RouteMeta {
  path: string;
  titleKey: MessageKey;
  icon: IconName;
  section: Section;
  /** The dotted codename the server enforces. Absent: any signed-in user. */
  permission?: string;
  /** True while the screen runs on placeholder data. */
  preview?: boolean;
  /** Kept out of the sidebar, but still titled and still in the trail. */
  hidden?: boolean;
}

export const ROUTES: readonly RouteMeta[] = [
  { path: "/", titleKey: "nav.dashboard", icon: "dashboard", section: "operate", preview: true },
  {
    path: "/pos",
    titleKey: "nav.register",
    icon: "register",
    section: "operate",
    permission: "sales.create_order",
  },
  {
    path: "/orders",
    titleKey: "nav.orders",
    icon: "orders",
    section: "operate",
    permission: "sales.create_order",
  },
  { path: "/kitchen", titleKey: "nav.kitchen", icon: "kitchen", section: "operate", preview: true },
  { path: "/tables", titleKey: "nav.tables", icon: "tables", section: "operate", preview: true },
  {
    path: "/inventory/stock",
    titleKey: "nav.stock",
    icon: "inventory",
    section: "inventory",
    permission: "inventory.view_stock",
  },
  {
    path: "/inventory/receipts",
    titleKey: "nav.receipts",
    icon: "receipt",
    section: "inventory",
    permission: "inventory.view_stock",
  },
  {
    path: "/inventory/waste",
    titleKey: "nav.waste",
    icon: "trash",
    section: "inventory",
    permission: "inventory.view_stock",
  },
  {
    path: "/inventory/counts",
    titleKey: "nav.counts",
    icon: "check",
    section: "inventory",
    permission: "inventory.view_stock",
  },
  {
    path: "/catalog/ingredients",
    titleKey: "nav.ingredients",
    icon: "catalog",
    section: "catalog",
    permission: "catalog.view_catalog",
  },
  {
    path: "/catalog/categories",
    titleKey: "nav.categories",
    icon: "category",
    section: "catalog",
    permission: "catalog.view_catalog",
  },
  {
    path: "/catalog/brands",
    titleKey: "nav.brands",
    icon: "star",
    section: "catalog",
    permission: "catalog.view_catalog",
  },
  {
    path: "/costing",
    titleKey: "nav.costing",
    icon: "reports",
    section: "catalog",
    permission: "sales.view_costing",
  },
  {
    path: "/customers",
    titleKey: "nav.customers",
    icon: "customers",
    section: "insight",
    preview: true,
  },
  {
    path: "/reports",
    titleKey: "nav.reports",
    icon: "reports",
    section: "insight",
    preview: true,
  },
];

/**
 * The screen a path belongs to.
 *
 * Longest match wins, so a future `/orders/123` still resolves to Orders
 * rather than to `/`, which every path starts with.
 */
export function metaFor(pathname: string): RouteMeta | undefined {
  if (pathname === "/") return ROUTES.find((route) => route.path === "/");

  return ROUTES.filter((route) => route.path !== "/" && pathname.startsWith(route.path)).sort(
    (a, b) => b.path.length - a.path.length,
  )[0];
}
