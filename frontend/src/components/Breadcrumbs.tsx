/**
 * Where you are, and the way back up.
 *
 * Built from the route table rather than from the URL's text: a path segment
 * is not a label, and splitting `/catalog/ingredients` into "catalog" and
 * "ingredients" produces a trail in English on a Spanish screen.
 *
 * The current page is the last crumb and is not a link -- it carries
 * `aria-current="page"` instead. A link to the page you are on is noise for a
 * mouse and a dead end for a screen reader.
 */

import { Anchor, Group, Text } from "@mantine/core";
import { Link, useRouterState } from "@tanstack/react-router";

import { metaFor, SECTION_LABEL } from "@/app/routeMeta";
import { useI18n } from "@/i18n/context";
import { Icon } from "./icons/Icon";

export function Breadcrumbs() {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const meta = metaFor(pathname);

  // The dashboard is the root of the trail; it does not sit inside itself.
  const atRoot = !meta || meta.path === "/";

  return (
    <nav aria-label={t("nav.breadcrumb")}>
      <Group gap="var(--space-2)" wrap="wrap" style={{ fontSize: "var(--text-small)" }}>
        {atRoot ? (
          <Text size="sm" c="dimmed" aria-current="page">
            {t("nav.dashboard")}
          </Text>
        ) : (
          <>
            <Anchor
              component={Link}
              to="/"
              c="dimmed"
              underline="hover"
              size="sm"
              className="crumb-link"
            >
              {t("nav.dashboard")}
            </Anchor>

            <Text c="dimmed" aria-hidden="true" component="span" style={{ display: "flex" }}>
              <Icon name="chevronRight" size="0.9em" />
            </Text>

            {/* The group is a label, not a destination: there is no page that
                lists "everything in Catalogue". */}
            <Text size="sm" c="dimmed">
              {t(SECTION_LABEL[meta.section])}
            </Text>

            <Text c="dimmed" aria-hidden="true" component="span" style={{ display: "flex" }}>
              <Icon name="chevronRight" size="0.9em" />
            </Text>

            <Text size="sm" fw={600} aria-current="page">
              {t(meta.titleKey)}
            </Text>
          </>
        )}
      </Group>
    </nav>
  );
}
