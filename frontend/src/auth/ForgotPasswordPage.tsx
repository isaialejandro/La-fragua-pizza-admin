/**
 * Ask for a reset link.
 *
 * The confirmation says the same thing whether or not the address holds an
 * account -- "if an account exists for this, the link is there". Anything
 * more helpful would answer the question "does this person work here?" for
 * anyone who cares to ask, and the server sends no mail for an address it
 * does not know.
 *
 * The only failures that get their own wording are the two the person can
 * act on: a lockout and an unreachable server.
 */

import { Alert, Anchor, Button, Stack, Text, TextInput } from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { requestPasswordReset } from "@/api/auth";
import { ApiError, ErrorCode } from "@/api/errors";
import { useT } from "@/i18n/context";
import { AuthCard } from "./AuthCard";

export function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState("");

  const ask = useMutation({
    mutationFn: () => requestPasswordReset(email),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    ask.mutate();
  }

  const backToSignIn = (
    <Anchor
      component={Link}
      to="/login"
      ta="center"
      size="sm"
      style={{ minHeight: "var(--touch-min)", display: "grid", placeItems: "center" }}
    >
      {t("reset.backToSignIn")}
    </Anchor>
  );

  if (ask.isSuccess) {
    return (
      <AuthCard title={t("reset.request.sent.title")}>
        <Stack gap="var(--space-4)">
          {/* role="status", not "alert": this is the expected outcome, and an
              alert interrupts a screen reader for something nothing is wrong
              with. */}
          <Text role="status" size="sm">
            {t("reset.request.sent.body", { email })}
          </Text>
          {backToSignIn}
        </Stack>
      </AuthCard>
    );
  }

  const throttled = ask.error instanceof ApiError && ask.error.code === ErrorCode.throttled;

  return (
    <AuthCard title={t("reset.request.title")}>
      <Stack gap="var(--space-4)">
        <Text size="sm" c="dimmed">
          {t("reset.request.intro")}
        </Text>

        {ask.isError && (
          <Alert role="alert" color="chili" variant="light">
            {throttled ? t("reset.request.throttled") : t("auth.serverError")}
          </Alert>
        )}

        <form onSubmit={onSubmit} noValidate>
          <Stack gap="var(--space-4)">
            <TextInput
              label={t("auth.email")}
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
            <Button type="submit" loading={ask.isPending} fullWidth>
              {ask.isPending ? t("reset.request.sending") : t("reset.request.submit")}
            </Button>
            {backToSignIn}
          </Stack>
        </form>
      </Stack>
    </AuthCard>
  );
}
