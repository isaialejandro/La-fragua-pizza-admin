/**
 * Render children only when the user holds a permission.
 *
 * Default is to hide. The plan's rule: hide an unpermitted action, and only
 * *disable* it with a reason where someone would expect it to exist -- an
 * absent button is quiet, but a button that vanished between two visits is
 * confusing, and the reason is what closes that gap.
 */

import type { ReactNode } from "react";

import { useAuth } from "./context";

export function Can({
  permission,
  children,
  fallback = null,
}: {
  permission: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return useAuth().can(permission) ? <>{children}</> : <>{fallback}</>;
}
