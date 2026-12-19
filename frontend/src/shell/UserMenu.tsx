/**
 * The signed-in user, and the way out.
 *
 * Shows the name rather than the email where there is one: a shared tablet in
 * a kitchen is read at arm's length, and "Ana Ruiz" is legible where an email
 * address is not.
 */

import { Button, Menu, Text } from "@mantine/core";

import { logout } from "@/api/auth";
import { useAuth } from "@/auth/context";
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
        <Button
          variant="subtle"
          size="sm"
          aria-label={t("user.menu")}
          style={{ minHeight: "var(--touch-min)" }}
        >
          {label}
        </Button>
      </Menu.Target>

      <Menu.Dropdown>
        <Menu.Label>
          <Text size="xs" c="dimmed">
            {roles}
          </Text>
        </Menu.Label>
        <Menu.Divider />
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
