/** Previous and next, with where you are. Renders nothing for a single page. */

import { useT } from "@/i18n/context";

export interface PagerProps {
  page: number;
  pages: number;
  /** Names the navigation landmark: "Ingredient pagination". */
  label: string;
  onChange: (page: number) => void;
  /** Also offer the first, last and neighbouring pages by number. */
  numbered?: boolean;
}

export function Pager({ page, pages, label, onChange, numbered }: PagerProps) {
  const t = useT();

  if (pages <= 1) return null;

  const numbers = numbered
    ? [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages)
    : [];

  return (
    <nav className="pager" aria-label={label}>
      <button type="button" className="btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t("pager.previous")}
      </button>
      <span aria-live="polite">{t("pager.status", { page, pages })}</span>
      {numbers.map((number) => (
        <button
          key={number}
          type="button"
          className={number === page ? "btn primary" : "btn"}
          aria-current={number === page ? "page" : undefined}
          onClick={() => onChange(number)}
        >
          {number}
        </button>
      ))}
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
