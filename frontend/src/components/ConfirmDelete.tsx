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

import { useState } from "react";

import { ApiError } from "@/api/errors";
import { SmokeDialog } from "@/components/SmokeDialog";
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
  // The caller clears the name as it closes; keep it for the exit animation.
  const [shown, setShown] = useState(name);
  if (opened && name !== shown) setShown(name);

  return (
    <SmokeDialog
      open={opened}
      onClose={onClose}
      title={t("action.delete")}
      footer={
        <>
          {/* First, and without `data-close`, so it takes focus: the safe answer. */}
          <button type="button" className="btn" onClick={onClose} disabled={pending}>
            {t("action.cancel")}
          </button>
          <button type="button" className="btn danger" onClick={onConfirm} disabled={pending}>
            {t("action.delete")}
          </button>
        </>
      }
    >
      {error instanceof ApiError && (
        // A refused delete is usually a protected relation -- an ingredient
        // a recipe still points at. The server's message says which, so it
        // is shown rather than replaced with something generic.
        <div className="alert err" role="alert">
          {error.message}
        </div>
      )}
      <p>{t("action.delete.confirm", { name: shown })}</p>
    </SmokeDialog>
  );
}
