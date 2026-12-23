/**
 * The browser half of ADR-0011: a form states each field's rule result, and this
 * decides what to show and whether the request may be sent.
 *
 * Nothing is flagged before the first submit. After it, a field clears as soon as
 * it is corrected. The server's field errors show whenever the browser has
 * nothing to say about that field.
 */

import { useState } from "react";

import { ApiError } from "@/api/errors";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import type { ErrorCode } from "@/lib/validate";

export function useFieldCheck(
  codes: Readonly<Record<string, ErrorCode | null>>,
  serverError: unknown,
  places: Readonly<Record<string, number>> = {},
) {
  const t = useT();
  const [tried, setTried] = useState(false);

  /** `aliases` are other names the server may report the same field under. */
  function errorFor(field: string, ...aliases: string[]): string | undefined {
    const code = tried ? codes[field] : null;
    if (code) return t(`validate.${code}` as MessageKey, { places: places[field] ?? 0 });
    if (!(serverError instanceof ApiError)) return undefined;
    for (const name of [field, ...aliases]) {
      const message = serverError.fieldError(name);
      if (message) return message;
    }
    return undefined;
  }

  function passes(): boolean {
    setTried(true);
    const ok = Object.values(codes).every((code) => !code);
    if (!ok) {
      // After the render that marks them, so the first invalid field exists.
      requestAnimationFrame(() => {
        // The last dialog is the one on top.
        const dialog = [...document.querySelectorAll(".dialog")].pop();
        dialog?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
    }
    return ok;
  }

  return { errorFor, passes };
}
