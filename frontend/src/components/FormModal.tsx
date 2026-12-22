/**
 * The shell every create/edit form in the app renders inside.
 *
 * It owns the things that are the same on every form and easy to get subtly
 * wrong once per screen: the dialog semantics, the non-field error banner, the
 * submit/cancel pair, and the rule that a pending submit disables both.
 *
 * It owns nothing about *which* fields a resource has. The caller passes those
 * as children and keeps its own state, so this component never grows a
 * per-resource branch.
 */

import { Alert, Button, Group, Modal, Stack } from "@mantine/core";
import type { FormEvent, ReactNode } from "react";

import { ApiError } from "@/api/errors";
import { useT } from "@/i18n/context";

export interface FormModalProps {
  opened: boolean;
  title: string;
  /** Non-field failure from the server, if the last submit produced one. */
  error?: unknown;
  pending?: boolean;
  submitLabel?: string;
  children: ReactNode;
  onSubmit: () => void;
  onClose: () => void;
}

/**
 * The message for a failure that belongs to no single field.
 *
 * Field-scoped errors are the form's own business -- each input shows its own
 * -- so a 400 that carries only those produces no banner, and the person sees
 * the problem next to the box they have to fix rather than twice.
 */
function bannerMessage(error: unknown): string | null {
  // A non-ApiError is almost always a network failure. Anything that is not
  // already text is not worth rendering as "[object Object]".
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : null;
  if (error.status === 400 && Object.keys(error.details ?? {}).length > 0) return null;
  return error.message;
}

export function FormModal({
  opened,
  title,
  error,
  pending = false,
  submitLabel,
  children,
  onSubmit,
  onClose,
}: FormModalProps) {
  const t = useT();
  const banner = bannerMessage(error);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={title}
      centered
      // The form is the point of the dialog; closing it by clicking past the
      // edge loses typing with no undo.
      closeOnClickOutside={false}
      overlayProps={{ backgroundOpacity: 0.55, blur: 2 }}
    >
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="var(--space-4)">
          {banner !== null && (
            <Alert role="alert" color="chili" variant="light">
              {banner}
            </Alert>
          )}

          {children}

          <Group justify="flex-end" gap="var(--space-2)">
            <Button variant="subtle" onClick={onClose} disabled={pending}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {submitLabel ?? t("action.save")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
