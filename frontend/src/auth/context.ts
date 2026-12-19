/** The auth context and its hook, kept apart from the provider component. */

import { createContext, use } from "react";

import type { Me } from "@/api/queries";
import type { Locale } from "@/i18n/messages";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthValue {
  status: AuthStatus;
  me: Me | undefined;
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
