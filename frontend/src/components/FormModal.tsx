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

import { useId, type FormEvent, type ReactNode } from "react";

import { ApiError } from "@/api/errors";
import { SmokeDialog } from "@/components/SmokeDialog";
import type { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";

export interface FormModalProps {
  /** From `useFieldCheck`: judges a field as it is left. */
  watch?: ReturnType<typeof useFieldCheck>["watch"];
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
  watch,
  children,
  onSubmit,
  onClose,
}: FormModalProps) {
  const t = useT();
  const formId = useId();
  const banner = bannerMessage(error);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <SmokeDialog
      open={opened}
      onClose={onClose}
      title={title}
      // The form is the point of the dialog; a click past the edge loses typing.
      dismissOnBackdrop={false}
      footer={
        <>
          <button
            type="button"
            className="btn"
            data-close
            // Keeps focus in the field, so no error appears under a moving button.
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClose}
            disabled={pending}
          >
            {t("action.cancel")}
          </button>
          <button
            type="submit"
            form={formId}
            className="btn primary"
            onMouseDown={(event) => event.preventDefault()}
            disabled={pending}
          >
            {submitLabel ?? t("action.save")}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} {...watch} noValidate className="content-stack">
        {banner !== null && (
          <div className="alert err" role="alert">
            {banner}
          </div>
        )}

        {children}
      </form>
    </SmokeDialog>
  );
}
