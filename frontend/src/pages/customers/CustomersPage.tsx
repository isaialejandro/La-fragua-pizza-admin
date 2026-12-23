/**
 * Customers: who comes in, how often, and what they spend.
 *
 * Laid out from the approved template (docs/design/mockups/clientes.html): a
 * search over name and phone that narrows as you type, and a list that becomes
 * labelled cards on a phone.
 *
 * **Preview.** Placeholder customers; nothing here can be changed.
 */

import { useMemo, useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import type { Tone } from "@/components/tone";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDay, formatMoney } from "@/lib/format";
import { CUSTOMERS, type Customer } from "@/mock/shop";

const TIER_TONE: Record<Customer["tier"], Tone> = {
  vip: "ok",
  frequent: "warn",
  regular: "neutral",
};

export function CustomersPage() {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term === "") return CUSTOMERS;
    return CUSTOMERS.filter((c) => `${c.name} ${c.phone}`.toLowerCase().includes(term));
  }, [query]);

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.customers")}
        eyebrow={t("nav.section.insight")}
        caption={t("customers.caption")}
        preview
      />

      <section className="panel">
        <header>
          <label className="search" style={{ flex: "1 1 260px" }}>
            <span className="sr">{t("customers.searchPlaceholder")}</span>
            <input
              type="search"
              value={query}
              placeholder={t("customers.searchPlaceholder")}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <span className="hint" aria-live="polite">
            {rows.length} / {CUSTOMERS.length}
          </span>
        </header>

        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("customers.name")}</th>
                <th>{t("customers.phone")}</th>
                <th>{t("customers.lastVisit")}</th>
                <th className="r">{t("customers.visits")}</th>
                <th className="r">{t("customers.spent")}</th>
                <th>{t("customers.tier")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td data-label={t("customers.name")}>
                    <b>{c.name}</b>
                  </td>
                  <td data-label={t("customers.phone")} className="num">
                    {c.phone}
                  </td>
                  <td data-label={t("customers.lastVisit")}>
                    {formatDay(c.lastVisit, locale, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </td>
                  <td data-label={t("customers.visits")} className="r num">
                    {c.visits}
                  </td>
                  <td data-label={t("customers.spent")} className="r num">
                    {formatMoney(c.spent)}
                  </td>
                  <td data-label={t("customers.tier")}>
                    <StatusBadge tone={TIER_TONE[c.tier]}>
                      {t(`customers.tier.${c.tier}` as MessageKey)}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <div className="empty">{t("customers.noMatch")}</div>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
