/**
 * Sign in.
 *
 * Email and password, and nothing clever. The plan's second factor (TOTP for
 * privileged roles) and the reset flow are separate work; this screen is
 * deliberately the smallest thing that makes a session exist.
 *
 * One failure message for every rejection, whatever the server said: a
 * different message for "no such account" tells whoever is guessing which
 * email addresses are real.
 */

import { Alert, Box, Button, Paper, PasswordInput, Stack, TextInput, Title } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { login } from "@/api/auth";
import { ApiError, ErrorCode } from "@/api/errors";
import { queryKeys } from "@/api/queries";
import type { MessageKey } from "@/i18n/messages";
import { Brand } from "@/shell/Brand";
import { useT } from "@/i18n/context";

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

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const signIn = useMutation({
    mutationFn: () => login({ email, password }),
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
    <Box
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "var(--space-4)",
      }}
    >
      <Paper
        component="main"
        withBorder
        p="var(--space-8)"
        style={{
          width: "min(26rem, 100%)",
          background: "var(--surface-raised)",
          borderColor: "var(--border)",
        }}
      >
        <Stack gap="var(--space-6)">
          <Brand />
          <Title order={1} style={{ fontSize: "var(--text-title)" }}>
            {t("auth.signIn")}
          </Title>

          {signIn.isError && (
            // role="alert": a failure announced only in colour is a failure
            // half the people using this will miss.
            <Alert role="alert" color="red" variant="light">
              {t(failureKey(signIn.error))}
            </Alert>
          )}

          <form onSubmit={onSubmit} noValidate>
            <Stack gap="var(--space-4)">
              <TextInput
                label={t("auth.email")}
                type="email"
                name="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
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
            </Stack>
          </form>
        </Stack>
      </Paper>
    </Box>
  );
}
