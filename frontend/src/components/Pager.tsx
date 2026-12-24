/** Previous and next, with where you are. Renders nothing for a single page. */

import { useT } from "@/i18n/context";

export interface PagerProps {
  page: number;
  pages: number;
  /** Names the navigation landmark: "Ingredient pagination". */
  label: string;
  onChange: (page: number) => void;
}

export function Pager({ page, pages, label, onChange }: PagerProps) {
  const t = useT();

  if (pages <= 1) return null;

  return (
    <nav className="pager" aria-label={label}>
      <button type="button" className="btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t("pager.previous")}
      </button>
      <span aria-live="polite">{t("pager.status", { page, pages })}</span>
      <button
        type="button"
        className="btn"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        {t("pager.next")}
      </button>
    </nav>
  );
}
