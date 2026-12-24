/**
 * The floor: every table, what state it is in, and for how long.
 *
 * Laid out from the approved template (docs/design/mockups/mesas.html): the
 * plan of the room as tappable tables, and a panel for the one chosen. Each
 * table names its state in words as well as colour.
 *
 * **Preview.** Placeholder floor; nothing here can be changed.
 */

import { useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import type { Tone } from "@/components/tone";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { TABLES, type ShopTable } from "@/mock/shop";

const STATE_LABEL: Record<ShopTable["state"], MessageKey> = {
  free: "tables.free",
  seated: "tables.seated",
  ordered: "tables.ordered",
  bill: "tables.bill",
  dirty: "tables.dirty",
};

const STATE_TONE: Record<ShopTable["state"], Tone> = {
  free: "ok",
  seated: "neutral",
  ordered: "warn",
  bill: "warn",
  dirty: "neutral",
};

export function TablesPage() {
  const { t } = useI18n();
  const [chosen, setChosen] = useState<number | null>(null);
  const free = TABLES.filter((table) => table.state === "free").length;
  const seats = TABLES.reduce((sum, table) => sum + table.seats, 0);
  const selected = TABLES.find((table) => table.number === chosen) ?? null;

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.tables")}
        eyebrow={t("nav.section.operate")}
        caption={t("tables.caption", { free: String(free), seats: String(seats) })}
        preview
      />

      <div className="split">
        <section className="panel" aria-labelledby="floor-title">
          <header>
            <h2 id="floor-title" style={{ fontSize: "1.1rem" }}>
              {t("nav.tables")}
            </h2>
            <div className="legend">
              {(Object.keys(STATE_LABEL) as ShopTable["state"][]).map((state) => (
                <span key={state}>
                  <i
                    style={{
                      background: `var(--state-${STATE_TONE[state] === "neutral" ? "warn" : STATE_TONE[state]})`,
                    }}
                  />
                  {t(STATE_LABEL[state])}
                </span>
              ))}
            </div>
          </header>
          <div className="body">
            <div className="floor-grid" role="group" aria-label={t("nav.tables")}>
              {TABLES.map((table) => (
                <button
                  key={table.number}
                  type="button"
                  className={`tbl-node ${table.state === "free" ? "free" : table.state === "dirty" ? "clean" : "occ"}`}
                  aria-pressed={chosen === table.number}
                  onClick={() => setChosen(table.number)}
                  aria-label={`${table.number}, ${t(STATE_LABEL[table.state])}, ${t("tables.seats", { n: String(table.seats) })}`}
                >
                  <b>{table.number}</b>
                  <small>{t(STATE_LABEL[table.state])}</small>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="panel" aria-labelledby="chosen-title">
          <header>
            <h2 id="chosen-title" style={{ fontSize: "1.1rem" }}>
              {selected ? `${t("nav.tables")} ${selected.number}` : t("tables.pick")}
            </h2>
            {selected ? (
              <StatusBadge tone={STATE_TONE[selected.state]}>
                {t(STATE_LABEL[selected.state])}
              </StatusBadge>
            ) : null}
          </header>
          <div className="body">
            {selected ? (
              <div className="list">
                <div className="trow">
                  <span>{t("tables.seats", { n: String(selected.seats) })}</span>
                </div>
                {selected.occupiedFor !== undefined ? (
                  <div className="trow">
                    <span>{t("tables.occupiedFor", { n: String(selected.occupiedFor) })}</span>
                  </div>
                ) : null}
                {selected.total !== undefined ? (
                  <div className="trow big">
                    <span>{t("order.total")}</span>
                    <span className="figure">{formatMoney(selected.total)}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
