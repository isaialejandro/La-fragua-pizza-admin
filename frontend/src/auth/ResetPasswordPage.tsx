/**
 * Set a new password, from the key in the emailed link.
 *
 * Two failures, two different screens, because they need opposite actions:
 * a dead key (expired, already spent, or never real) sends the person back to
 * ask for another link, while a password the server refuses keeps them here
 * with the field they can fix. `resetPassword` is what tells them apart.
 *
 * On success this does not sign anyone in. The reset endpoint deliberately
 * leaves no session, and handing someone a logged-in app from a link in an
 * email is a worse default than asking them to type the password they just
 * chose.
 */

import { Alert, Anchor, Button, PasswordInput, Stack, Text } from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { ResetOutcome, resetPassword } from "@/api/auth";
import { ApiError, ErrorCode } from "@/api/errors";
import { useT } from "@/i18n/context";
import { AuthCard } from "./AuthCard";

export function ResetPasswordPage({ resetKey }: { resetKey: string }) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mismatch, setMismatch] = useState(false);

  const save = useMutation({
    mutationFn: () => resetPassword(resetKey, password),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Checked here rather than by the server, which never sees the second
    // field: it exists to catch a typo in a password nobody can read back.
    if (password !== confirmation) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    save.mutate();
  }

  const signInLink = (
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

  if (save.isSuccess) {
    return (
      <AuthCard title={t("reset.done.title")}>
        <Stack gap="var(--space-4)">
          <Text role="status" size="sm">
            {t("reset.done.body")}
          </Text>
          {signInLink}
        </Stack>
      </AuthCard>
    );
  }

  const error = save.error instanceof ApiError ? save.error : null;

  if (error?.code === ResetOutcome.invalidKey) {
    return (
      <AuthCard title={t("reset.expired.title")}>
        <Stack gap="var(--space-4)">
          <Text role="alert" size="sm">
            {t("reset.expired.body")}
          </Text>
          <Button component={Link} to="/forgot-password" fullWidth>
            {t("reset.expired.again")}
          </Button>
          {signInLink}
        </Stack>
      </AuthCard>
    );
  }

  // Everything that is not a dead key leaves the form standing. A weak
  // password is reported against the field; a lockout or a dead server gets
  // the banner, because neither is anything about what was typed.
  const weak = error?.code === ResetOutcome.weakPassword;
  const fieldError = weak ? (error?.details?.password?.[0] ?? t("auth.serverError")) : undefined;

  function bannerMessage(): string | null {
    if (!error || weak) return null;
    if (error.code === ErrorCode.throttled) return t("auth.throttled");
    return t("auth.serverError");
  }

  const banner = bannerMessage();

  return (
    <AuthCard title={t("reset.form.title")}>
      <Stack gap="var(--space-4)">
        <Text size="sm" c="dimmed">
          {t("reset.form.intro")}
        </Text>

        {banner && (
          <Alert role="alert" color="chili" variant="light">
            {banner}
          </Alert>
        )}

        <form onSubmit={onSubmit} noValidate>
          <Stack gap="var(--space-4)">
            <PasswordInput
              label={t("reset.form.password")}
              name="password"
              autoComplete="new-password"
              required
              error={fieldError}
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />
            <PasswordInput
              label={t("reset.form.confirm")}
              name="confirmation"
              autoComplete="new-password"
              required
              error={mismatch ? t("reset.form.mismatch") : undefined}
              value={confirmation}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
            />
            <Button type="submit" loading={save.isPending} fullWidth>
              {save.isPending ? t("reset.form.saving") : t("reset.form.submit")}
            </Button>
            {signInLink}
          </Stack>
        </form>
      </Stack>
    </AuthCard>
  );
}
