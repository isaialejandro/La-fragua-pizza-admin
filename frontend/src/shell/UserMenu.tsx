/**
 * The signed-in user, their roles, the admin door if it is theirs, and the way
 * out.
 *
 * Shows the name rather than the username where there is one: a shared tablet
 * in a kitchen is read at arm's length, and "Ana Ruiz" is legible where a
 * login is not.
 *
 * The roles line is a `Menu.Label` -- dimmed and unclickable, because it is a
 * statement and not an action. The Django admin link underneath it *is* an
 * action, and it appears only when the server said this account may open the
 * admin (`admin_url`, null for everybody else). It is a real link to a real
 * path rather than a disabled item: an item that cannot be used should not be
 * drawn at all (ADR-0010).
 */

import { Button, Menu, Text } from "@mantine/core";

import { logout } from "@/api/auth";
import { useAuth } from "@/auth/context";
import { Icon } from "@/components/icons/Icon";
import { useT } from "@/i18n/context";

export function UserMenu({ onSignedOut }: { onSignedOut: () => void }) {
  const { me } = useAuth();
  const t = useT();

  if (!me) return null;

  const label = me.full_name?.trim() || me.email;
  const roles = me.roles.length > 0 ? me.roles.join(", ") : t("user.noRole");

  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Button variant="subtle" size="sm" aria-label={t("user.menu")} className="user-menu-btn">
          <span className="user-menu-icon">
            <Icon name="client" />
          </span>
          <span className="user-menu-name">{label}</span>
        </Button>
      </Menu.Target>

      <Menu.Dropdown>
        <Menu.Label>
          <Text size="xs" c="dimmed">
            {roles}
          </Text>
        </Menu.Label>
        <Menu.Divider />
        {me.admin_url ? (
          <Menu.Item
            component="a"
            href={me.admin_url}
            // A full page load on purpose: the Django admin is a separate
            // application served by Django, not a route in this router.
            target="_blank"
            rel="noopener"
          >
            {t("user.adminSite")}
          </Menu.Item>
        ) : null}
        <Menu.Item
          onClick={() => {
            // Fire and forget is wrong here: if the request fails the session
            // is still live, and a UI that says "signed out" while the cookie
            // works is the worst of both. So the redirect waits for the call,
            // and a failure leaves the menu where it was.
            void logout().then(onSignedOut);
          }}
        >
          {t("auth.signOut")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
