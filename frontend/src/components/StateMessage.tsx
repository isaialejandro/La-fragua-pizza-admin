/**
 * The three states every data view has to render honestly: loading, error,
 * empty.
 *
 * Kept as one module because they share layout and because splitting them
 * encourages skipping one. An error state that silently renders nothing is the
 * failure mode this guards against.
 */

import type { ReactNode } from "react";

import { ApiError, toDisplayMessage } from "@/api/errors";
import { useT } from "@/i18n/context";

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  const t = useT();

  return (
    <div className="content-stack" aria-busy="true" aria-live="polite">
      <span className="sr">{t("state.loading")}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton" aria-hidden="true" />
      ))}
    </div>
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
  const t = useT();
  const apiError = error instanceof ApiError ? error : undefined;
  const isRefusal = apiError?.isAuthFailure ?? false;

  return (
    <div className={isRefusal ? "alert state" : "alert state err"} role="alert">
      <strong>{isRefusal ? t("state.forbidden.title") : t("state.error.title")}</strong>
      <span>{toDisplayMessage(error)}</span>

      {apiError?.correlationId ? (
        <span className="hint">
          {t("state.reference")} <code>{apiError.correlationId}</code>
        </span>
      ) : null}

      {onRetry && !isRefusal ? (
        <button type="button" className="btn" onClick={onRetry}>
          {t("error.retry")}
        </button>
      ) : null}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  hint: string;
  action?: ReactNode;
}

export function EmptyState({ title, hint, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{hint}</p>
      {action}
    </div>
  );
}
