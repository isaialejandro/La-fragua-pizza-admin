/**
 * "This screen is a preview."
 *
 * Some screens are drawn against placeholder data because their backend does
 * not exist yet. The badge says the one thing that matters: the figures are
 * examples and nothing here is saved.
 */

import { useT } from "@/i18n/context";

export function PreviewBadge({ partly = false }: { partly?: boolean }) {
  const t = useT();
  const explain = t(partly ? "preview.explainPartly" : "preview.explain");

  return (
    <span className="tag warn preview" title={explain}>
      {t("preview.badge")}
      <span className="sr">. {explain}</span>
    </span>
  );
}
