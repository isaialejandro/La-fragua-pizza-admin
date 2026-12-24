/**
 * The gate between "there is a session" and the rest of the app.
 *
 * Three states, and the difference between the second and third is the whole
 * point: *checking* is not *refused*. Rendering the login screen while `/me`
 * is still in flight would flash it in front of a user who is perfectly well
 * signed in, every time they reload.
 */

import { Center, Loader, Text, Stack } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { ErrorState } from "@/components/StateMessage";
import { useAuth } from "./context";
import { useT } from "@/i18n/context";

export function RequireSession({ children }: { children: ReactNode }) {
  const { status, error, retry } = useAuth();
  const navigate = useNavigate();
  const t = useT();

  useEffect(() => {
    // replace, not push: a redirect the user did not ask for should not end
    // up in their history, where Back would bounce them straight out again.
    if (status === "anonymous") void navigate({ to: "/login", replace: true });
  }, [status, navigate]);

  if (status === "authenticated") return <>{children}</>;

  // The server did not answer. Say so and offer to ask again, rather than
  // redirecting to a login screen that cannot work either -- the session is
  // quite possibly still valid.
  if (status === "unreachable") {
    return (
      <Center style={{ minHeight: "50dvh" }}>
        <Stack align="center" gap="var(--space-3)" maw="34rem">
          <Text c="dimmed" size="sm" ta="center">
            {t("auth.unreachable")}
          </Text>
          <ErrorState error={error} onRetry={retry} />
        </Stack>
      </Center>
    );
  }

  return (
    <Center style={{ minHeight: "50dvh" }}>
      <Stack align="center" gap="var(--space-3)">
        <Loader size="sm" />
        <Text c="dimmed" size="sm">
          {status === "loading" ? t("auth.checking") : t("auth.required")}
        </Text>
      </Stack>
    </Center>
  );
}
