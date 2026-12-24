/** "Are you sure", with a reason when the server asks for one. */

import { useState } from "react";

import { ApiError } from "@/api/errors";
import { TextField } from "@/components/Field";
import { SmokeDialog } from "@/components/SmokeDialog";
import { useT } from "@/i18n/context";

export function ConfirmAction({
  open,
  title,
  message,
  reasonLabel,
  error,
  pending,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message?: string;
  reasonLabel?: string;
  error?: unknown;
  pending: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [reason, setReason] = useState("");
  const failure =
    error instanceof ApiError ? (error.fieldError("note") ?? error.message) : undefined;

  return (
    <SmokeDialog
      open={open}
      onClose={onClose}
      title={title}
      dismissOnBackdrop={false}
      footer={
        <>
          <button type="button" className="btn" data-close onClick={onClose} disabled={pending}>
            {t("action.cancel")}
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={pending || (reasonLabel !== undefined && reason.trim() === "")}
            onClick={() => onConfirm(reason.trim())}
          >
            {t("inv.confirm")}
          </button>
        </>
      }
    >
      <div className="content-stack">
        {failure ? (
          <div className="alert err" role="alert">
            {failure}
          </div>
        ) : null}
        {message ? <p>{message}</p> : null}
        {reasonLabel ? (
          <TextField
            label={reasonLabel}
            required
            maxLength={200}
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
        ) : null}
      </div>
    </SmokeDialog>
  );
}
