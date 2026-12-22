/**
 * The application shell: header, navigation, and the slot every page renders
 * into.
 *
 * Semantic landmarks (`header`, `nav`, `main`) rather than a stack of divs, so
 * a screen reader can jump between regions, and a skip link ahead of
 * everything so a keyboard user is not made to tab through the nav on every
 * page.
 *
 * Navigation is permission-filtered: a link to a list the user may not read
 * would be a link to a 403. The server is still the authority -- typing the
 * URL lands on the same refusal.
 */

import { Box, Container, Group } from "@mantine/core";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/auth/context";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { Brand } from "./Brand";
import { LanguageSwitch } from "./LanguageSwitch";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";

interface NavItem {
  to: string;
  labelKey: MessageKey;
  permission: string;
}

/** One canonical, untranslated route set: labels translate, paths do not. */
const NAV: readonly NavItem[] = [
  { to: "/catalog/ingredients", labelKey: "nav.ingredients", permission: "catalog.view_catalog" },
  { to: "/catalog/categories", labelKey: "nav.categories", permission: "catalog.view_catalog" },
];

function NavLink({ item }: { item: NavItem }) {
  const { t } = useI18n();

  return (
    <Link
      to={item.to}
      // The active link is the one the router matched, not one we track.
      activeProps={{ "aria-current": "page", style: { color: "var(--action)", fontWeight: 600 } }}
      inactiveProps={{ style: { color: "var(--text-muted)" } }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        minHeight: "var(--touch-min)",
        padding: "0 var(--space-2)",
        textDecoration: "none",
        fontSize: "var(--text-small)",
      }}
    >
      {t(item.labelKey)}
    </Link>
  );
}

export function AppShell() {
  const { can } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const visible = NAV.filter((item) => can(item.permission));

  return (
    <>
      <a className="skip-link" href="#main">
        {t("app.skipToContent")}
      </a>

      <Box
        component="header"
        style={{
          borderBottom: "1px solid var(--border)",
          background: "var(--surface)",
          position: "sticky",
          top: 0,
          zIndex: 10,
        }}
      >
        <Container size="xl" py="var(--space-3)">
          <Group justify="space-between" wrap="nowrap" gap="var(--space-4)">
            <Group gap="var(--space-6)" wrap="nowrap">
              <Brand />
              <nav aria-label={t("nav.label")}>
                <Group gap="var(--space-2)">
                  {visible.map((item) => (
                    <NavLink key={item.to} item={item} />
                  ))}
                </Group>
              </nav>
            </Group>

            <Group gap="var(--space-2)" wrap="nowrap">
              <LanguageSwitch />
              <ThemeToggle />
              <UserMenu
                onSignedOut={() => {
                  // Drop the cache before navigating: every cached answer was
                  // fetched with a session that no longer exists, and a
                  // half-rendered page of the previous user's data is both a
                  // privacy problem and a confusing one on a shared tablet.
                  queryClient.clear();
                  // replace, not push: the back button must not walk back
                  // into a page that needs the session we just ended.
                  void navigate({ to: "/login", replace: true });
                }}
              />
            </Group>
          </Group>
        </Container>
      </Box>

      <Container component="main" id="main" size="xl" py="var(--space-8)">
        <Outlet />
      </Container>
    </>
  );
}
