/**
 * The three states every data view has to render honestly: loading, error,
 * empty.
 *
 * Kept as one module because they share layout and because splitting them
 * encourages skipping one. An error state that silently renders nothing is the
 * failure mode this guards against.
 */

import { Alert, Button, Code, Group, Skeleton, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";

import { ApiError, toDisplayMessage } from "@/api/errors";

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Stack gap="xs" aria-busy="true" aria-live="polite">
      <Text className="visually-hidden">Cargando…</Text>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} height={44} radius="sm" />
      ))}
    </Stack>
  );
}

interface ErrorStateProps {
  error: unknown;
  onRetry?: (() => void) | undefined;
}

/**
 * Shows the operator-facing message, and the correlation id when there is one.
 *
 * The correlation id is the whole point of surfacing it: it is the single
 * string that ties what the operator saw to the server log line, and without
 * it a report is "it broke".
 */
export function ErrorState({ error, onRetry }: ErrorStateProps) {
  const apiError = error instanceof ApiError ? error : undefined;
  const isRefusal = apiError?.isAuthFailure ?? false;

  return (
    <Alert
      color={isRefusal ? "iron" : "ember"}
      variant="light"
      title={isRefusal ? "Sin permiso" : "No se pudo cargar"}
      role="alert"
    >
      <Stack gap="sm" align="flex-start">
        <Text size="sm">{toDisplayMessage(error)}</Text>

        {apiError?.correlationId ? (
          <Text size="xs" c="dimmed">
            Referencia: <Code>{apiError.correlationId}</Code>
          </Text>
        ) : null}

        {onRetry && !isRefusal ? (
          <Button variant="default" onClick={onRetry}>
            Reintentar
          </Button>
        ) : null}
      </Stack>
    </Alert>
  );
}

interface EmptyStateProps {
  title: string;
  hint: string;
  action?: ReactNode;
}

export function EmptyState({ title, hint, action }: EmptyStateProps) {
  return (
    <Stack
      align="center"
      gap="sm"
      py="var(--space-12)"
      style={{
        border: "1px dashed var(--color-border-strong)",
        borderRadius: "var(--radius-lg)",
        background: "var(--color-surface-sunken)",
      }}
    >
      <Title order={3} fw={600}>
        {title}
      </Title>
      <Text size="sm" c="dimmed" maw="42ch" ta="center">
        {hint}
      </Text>
      {action ? <Group mt="xs">{action}</Group> : null}
    </Stack>
  );
}
