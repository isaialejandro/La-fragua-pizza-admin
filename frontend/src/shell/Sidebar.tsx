/**
 * The left rail: every screen this user may open, grouped.
 *
 * Grouped rather than one flat list because eleven links in a column is a
 * search task. The groups say what a screen is *for* -- running the shop,
 * describing what it sells, looking back at it -- which is also roughly the
 * order of a shift.
 *
 * A link the user may not use is not drawn. That is courtesy, not security:
 * typing the URL lands on the same refusal, because the server checks every
 * request whatever the client chose to show (ADR-0007).
 *
 * Styling comes from the template's `.nav` classes (styles/components.css), so
 * the rail matches the mockups without inline styles.
 */

import { Link } from "@tanstack/react-router";

import { ROUTES, SECTION_LABEL, SECTIONS, type RouteMeta } from "@/app/routeMeta";
import { useAuth } from "@/auth/context";
import { Icon } from "@/components/icons/Icon";
import { useI18n } from "@/i18n/context";

function NavLink({ item, onNavigate }: { item: RouteMeta; onNavigate: () => void }) {
  const { t } = useI18n();

  return (
    <Link
      to={item.path}
      onClick={onNavigate}
      // The active link is the one the router matched, not one we track.
      // `exact` on the dashboard, or every path would light it up.
      activeOptions={{ exact: item.path === "/" }}
      activeProps={{ "aria-current": "page" }}
    >
      <Icon name={item.icon} size="1.1rem" />
      <span>{t(item.titleKey)}</span>
      {item.preview ? (
        <span className="pv" title={t("preview.explain")}>
          {t("preview.short")}
        </span>
      ) : null}
    </Link>
  );
}

export interface SidebarProps {
  /** Closes the drawer after a tap on a phone; a no-op on a desktop. */
  onNavigate: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const { can } = useAuth();
  const { t } = useI18n();

  const allowed = ROUTES.filter(
    (route) => !route.hidden && (route.permission === undefined || can(route.permission)),
  );

  return (
    <nav className="nav" aria-label={t("nav.label")}>
      {SECTIONS.map((section) => {
        const items = allowed.filter((route) => route.section === section);
        if (items.length === 0) return null;

        return (
          <div key={section}>
            <h2>{t(SECTION_LABEL[section])}</h2>
            {items.map((item) => (
              <NavLink key={item.path} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        );
      })}

      {allowed.length === 0 ? <p className="muted">{t("nav.empty")}</p> : null}
    </nav>
  );
}
