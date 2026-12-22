/**
 * The one place a destructive action is confirmed.
 *
 * Deliberately not a `window.confirm`: that dialog cannot be styled, cannot
 * be translated, and blocks the page in a way the browser tooling in this
 * project cannot read.
 *
 * The confirm button names the row, so "Eliminar Harina 000" is what gets
 * clicked rather than a bare "OK" that could have been attached to anything.
 */

import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";

import { ApiError } from "@/api/errors";
import { useT } from "@/i18n/context";

export interface ConfirmDeleteProps {
  opened: boolean;
  /** What is about to be deleted, in the user's own words. */
  name: string;
  error?: unknown;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDelete({
  opened,
  name,
  error,
  pending = false,
  onConfirm,
  onClose,
}: ConfirmDeleteProps) {
  const t = useT();

  return (
    <Modal opened={opened} onClose={onClose} title={t("action.delete")} centered>
      <Stack gap="var(--space-4)">
        {error instanceof ApiError && (
          // A refused delete is usually a protected relation -- an ingredient
          // a recipe still points at. The server's message says which, so it
          // is shown rather than replaced with something generic.
          <Alert role="alert" color="chili" variant="light">
            {error.message}
          </Alert>
        )}

        <Text size="sm">{t("action.delete.confirm", { name })}</Text>

        <Group justify="flex-end" gap="var(--space-2)">
          <Button variant="subtle" onClick={onClose} disabled={pending}>
            {t("action.cancel")}
          </Button>
          <Button color="chili" loading={pending} onClick={onConfirm}>
            {t("action.delete")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
