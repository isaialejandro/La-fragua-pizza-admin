/**
 * "This screen is a preview."
 *
 * Some screens are drawn against placeholder data because their backend does
 * not exist yet. The badge says the one thing that matters: the figures are
 * examples and nothing here is saved.
 */

import { useT } from "@/i18n/context";

export function PreviewBadge() {
  const t = useT();

  return (
    <span className="tag warn preview" title={t("preview.explain")}>
      {t("preview.badge")}
      <span className="sr">. {t("preview.explain")}</span>
    </span>
  );
}
