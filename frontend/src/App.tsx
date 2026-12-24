/**
 * The app: providers, then the router.
 *
 * Order matters. I18n is outermost because the auth layer reads the locale
 * and pushes the user's stored language into it, and the router's pages are
 * inside both so every screen -- including the login screen, which has no
 * session -- can translate.
 */

import { RouterProvider } from "@tanstack/react-router";
import { useState } from "react";

import { AuthProvider } from "@/auth/AuthProvider";
import { I18nProvider } from "@/i18n/I18nProvider";
import { createAppRouter } from "@/app/router";

export function App() {
  // One router per mount, created lazily: a module-level instance would be
  // shared between tests and carry the previous test's history into the next.
  const [router] = useState(createAppRouter);

  return (
    <I18nProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </I18nProvider>
  );
}
