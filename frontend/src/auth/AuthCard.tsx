/**
 * The frame the three session-less screens share: sign in, ask for a reset
 * link, set a new password.
 *
 * A brand panel beside the form on wide screens, stacked on phones with the
 * form first. The form sits in the `main` landmark under the page's `h1`, so
 * each screen inside it is a heading and a form, not a layout.
 *
 * Styling is the template's `.auth` classes (styles/components.css).
 */

import type { ReactNode } from "react";

import { Brand } from "@/shell/Brand";
import { useT } from "@/i18n/context";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();

  return (
    <div className="auth">
      <aside className="auth-brand" aria-label={t("app.name")}>
        <Brand />
        <div>
          <h2>{t("auth.tagline")}</h2>
        </div>
      </aside>

      <div className="auth-main">
        <main className="auth-card">
          <h1>{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
