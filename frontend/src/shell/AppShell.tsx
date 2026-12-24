/**
 * The application shell: a left rail, a header, and the slot every page
 * renders into.
 *
 * A point of sale is used two ways at once -- a manager at a desk with a wide
 * screen, and a tablet propped by the pass -- so the rail is permanent above
 * 1024px and a drawer below it, from one declaration rather than two layouts.
 *
 * Semantic landmarks (`header`, `nav`, `main`) rather than a stack of divs, so
 * a screen reader can jump between regions, and a skip link ahead of
 * everything so a keyboard user is not made to tab through eleven nav links on
 * every page.
 */

import { AppShell as MantineAppShell, Burger, Group } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useI18n } from "@/i18n/context";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Brand } from "./Brand";
import { GlobalSearch } from "./GlobalSearch";
import { LanguageSwitch } from "./LanguageSwitch";
import { NotificationsMenu } from "./NotificationsMenu";
import { Sidebar } from "./Sidebar";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";

export function AppShell() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [opened, { toggle, close }] = useDisclosure(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  // Close the drawer when the route changes by any means -- a breadcrumb, the
  // back button, a redirect -- not only when a nav link is tapped.
  useEffect(close, [pathname, close]);

  return (
    <MantineAppShell
      header={{ height: 64 }}
      navbar={{ width: 260, breakpoint: "lg", collapsed: { mobile: !opened } }}
      padding={0}
      // Under the dialog scrim (60); Mantine's default of 100 draws the header over it.
      zIndex={50}
    >
      <a className="skip-link" href="#main">
        {t("app.skipToContent")}
      </a>

      <MantineAppShell.Header
        style={{ background: "var(--surface-raised)", borderBottom: "1px solid var(--rule)" }}
      >
        <Group h="100%" px="var(--space-4)" gap="var(--space-4)" wrap="nowrap">
          <Burger
            opened={opened}
            onClick={toggle}
            hiddenFrom="lg"
            size="sm"
            aria-label={t("nav.toggle")}
          />

          {/* The brand repeats in the rail on a desktop; on a phone the rail
              is hidden, so this is the only place it appears. */}
          <Group hiddenFrom="lg" className="header-brand">
            <Brand />
          </Group>

          <GlobalSearch />

          <Group gap="var(--space-1)" wrap="nowrap" ml="auto">
            <NotificationsMenu />
            <LanguageSwitch />
            <ThemeToggle />
            <UserMenu
              onSignedOut={() => {
                // Drop the cache before navigating: every cached answer was
                // fetched with a session that no longer exists, and a
                // half-rendered page of the previous user's data is both a
                // privacy problem and a confusing one on a shared tablet.
                queryClient.clear();
                // replace, not push: the back button must not walk back into a
                // page that needs the session we just ended.
                void navigate({ to: "/login", replace: true });
              }}
            />
          </Group>
        </Group>
      </MantineAppShell.Header>

      {/* `component="div"`: Mantine's navbar is a `<nav>` by default, and the
          Sidebar inside it is the real one. Two nested navigation landmarks
          make "jump to navigation" ambiguous and leave the outer one
          unnamed. */}
      <MantineAppShell.Navbar
        component="div"
        style={{ background: "var(--surface)", borderRight: "1px solid var(--border)" }}
      >
        <Group
          p="var(--space-4)"
          visibleFrom="lg"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <Brand />
        </Group>

        <Sidebar onNavigate={close} />
      </MantineAppShell.Navbar>

      <MantineAppShell.Main id="main" style={{ background: "var(--canvas)" }}>
        <div style={{ padding: "var(--space-6)", maxWidth: "96rem", margin: "0 auto" }}>
          {/* Drawn once, here, because it describes the location rather than
              the page -- and because a page that renders its own trail cannot
              be rendered without a router. */}
          <div style={{ marginBottom: "var(--space-4)" }}>
            <Breadcrumbs />
          </div>

          <Outlet />
        </div>
      </MantineAppShell.Main>
    </MantineAppShell>
  );
}
