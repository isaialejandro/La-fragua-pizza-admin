/**
 * Sign in.
 *
 * Username and password. The server also accepts an email address in that
 * field -- both columns are unique, so either resolves to one account -- which
 * is why the input is not typed `email` and why nothing here validates the
 * shape of what was typed.
 *
 * One failure message for every rejection, whatever the server said: a
 * different message for "no such account" tells whoever is guessing which
 * usernames are real.
 */

import { Alert, Anchor, Button, PasswordInput, Stack, TextInput } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { login } from "@/api/auth";
import { ApiError, ErrorCode } from "@/api/errors";
import { queryKeys } from "@/api/queries";
import type { MessageKey } from "@/i18n/messages";
import { useT } from "@/i18n/context";
import { AuthCard } from "./AuthCard";

/**
 * Which message a refused sign-in deserves.
 *
 * Rejected credentials all read the same, on purpose. A lockout and a server
 * fault do not: telling someone their password is wrong when the server is
 * rate-limiting them sends them back to retype a password that was right,
 * which extends the lockout.
 */
function failureKey(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return "auth.failed";
  if (error.code === ErrorCode.throttled) return "auth.throttled";
  if (error.code === ErrorCode.internalError) return "auth.serverError";
  return "auth.failed";
}

export function LoginPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const signIn = useMutation({
    mutationFn: () => login({ username, password }),
    onSuccess: async () => {
      // The session changed, so every cached answer was fetched as somebody
      // else -- or as nobody. Refetch /me before leaving this screen, or the
      // shell renders with the anonymous answer still in the cache.
      await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
      void navigate({ to: "/", replace: true });
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    signIn.mutate();
  }

  return (
    <AuthCard title={t("auth.signIn")}>
      {signIn.isError && (
        // role="alert": a failure announced only in colour is a failure
        // half the people using this will miss.
        <Alert role="alert" color="chili" variant="light">
          {t(failureKey(signIn.error))}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate>
        <Stack gap="var(--space-4)">
          <TextInput
            label={t("auth.username")}
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            // A tablet that capitalises the first letter turns "ana" into
            // "Ana". The server folds case, but the field should not be
            // doing something the user then has to undo.
            spellCheck={false}
            required
            value={username}
            onChange={(event) => setUsername(event.currentTarget.value)}
          />
          <PasswordInput
            label={t("auth.password")}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          <Button type="submit" loading={signIn.isPending} fullWidth>
            {signIn.isPending ? t("auth.signingIn") : t("auth.signIn")}
          </Button>
          {/* Below the button, not above it: the way in comes first. */}
          <Anchor
            component={Link}
            to="/forgot-password"
            ta="center"
            size="sm"
            style={{ minHeight: "var(--touch-min)", display: "grid", placeItems: "center" }}
          >
            {t("reset.link")}
          </Anchor>
        </Stack>
      </form>
    </AuthCard>
  );
}
