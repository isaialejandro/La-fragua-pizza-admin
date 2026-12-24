/** The auth context and its hook, kept apart from the provider component. */

import { createContext, use } from "react";

import type { Me } from "@/api/queries";
import type { Locale } from "@/i18n/messages";

/**
 * `unreachable` is not a flavour of `anonymous`.
 *
 * `/me` failing because the server is down or the network dropped says nothing
 * about whether a session exists. Folding that into `anonymous` bounced a
 * signed-in user to the login screen on every backend restart -- where signing
 * in failed too, because the server was still down.
 */
export type AuthStatus = "loading" | "authenticated" | "anonymous" | "unreachable";

export interface AuthValue {
  status: AuthStatus;
  me: Me | undefined;
  /** Why the session could not be established. Only set when `status` is `unreachable`. */
  error: unknown;
  /** Ask the server again. Only meaningful while `status` is `unreachable`. */
  retry: () => void;
  /** True when the user holds this dotted codename. A superuser holds all of them. */
  can: (permission: string) => boolean;
  /** Change the interface language, locally and on the user's row. */
  setLanguage: (locale: Locale) => void;
}

export const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}
