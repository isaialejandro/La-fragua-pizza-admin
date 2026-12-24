/**
 * Who is signed in, and what the UI may offer them.
 *
 * `can()` exists so a component asks a question in the same vocabulary the
 * server answers in -- dotted permission codenames, never role names. A check
 * against a role breaks when somebody renames "Gerente de Inventario"; a
 * check against `inventory.adjust_stock` does not (ADR-0007).
 *
 * None of this is a security control. Hiding a button the user does not hold
 * is courtesy; the server refuses the request regardless. The value is that a
 * person is not shown an action that will fail.
 */

import { useEffect, useMemo, useRef, type ReactNode } from "react";

import { ApiError } from "@/api/errors";
import { useMe, useUpdateMe } from "@/api/queries";
import { useI18n } from "@/i18n/context";
import { isLocale, type Locale } from "@/i18n/messages";
import { AuthContext, type AuthValue } from "./context";

/**
 * True when `/me` failed for a reason that says nothing about the session.
 *
 * Status 0 is a transport failure -- offline, DNS, connection reset -- and 5xx
 * is the server breaking. Neither means "you are not signed in". A 401 or 403
 * does, and falls through to `anonymous`.
 */
function isUnreachable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return error != null;
  return error.status === 0 || error.status >= 500;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const query = useMe();
  const updateMe = useUpdateMe();
  const { setLocale } = useI18n();

  const me = query.data;
  const serverLanguage = me?.language;

  // The user's stored language wins over whatever this browser remembered:
  // the preference belongs to the person, and the tablet at the counter is
  // shared. Applied once per value -- tracked in a ref rather than by
  // comparing with the current locale, so a manual switch afterwards is not
  // reverted on the next render.
  const applied = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!isLocale(serverLanguage)) return;
    if (applied.current === serverLanguage) return;
    applied.current = serverLanguage;
    setLocale(serverLanguage);
  }, [serverLanguage, setLocale]);

  // `mutate` and `refetch`, not the objects holding them: useMutation and
  // useQuery return a fresh result object every render, so depending on those
  // made this useMemo recompute every time and hand each consumer a new value.
  const changeLanguage = updateMe.mutate;
  const refetch = query.refetch;

  const value = useMemo<AuthValue>(() => {
    const granted = new Set(me?.permissions ?? []);

    return {
      status: query.isPending
        ? "loading"
        : me
          ? "authenticated"
          : isUnreachable(query.error)
            ? "unreachable"
            : "anonymous",
      error: query.error,
      retry: () => void refetch(),
      me,
      // No special case for is_superuser: the server already expands a
      // superuser's permissions into this list, so one code path covers both
      // and the client cannot disagree with the server about what it holds.
      can: (permission: string) => granted.has(permission),
      setLanguage: (next: Locale) => {
        setLocale(next);
        applied.current = next;
        if (me) changeLanguage({ language: next });
      },
    };
  }, [me, query.isPending, query.error, setLocale, changeLanguage, refetch]);

  return <AuthContext value={value}>{children}</AuthContext>;
}
