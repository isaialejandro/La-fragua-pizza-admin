import type { Breakdown } from "@/api/sales";
import { useI18n } from "@/i18n/context";
import { formatMoney, formatUnitMoney } from "@/lib/format";
import { shiftDecimal } from "@/lib/units";

/** The itemised figures behind one unit's price. */
export function BreakdownList({ figures }: { figures: Breakdown }) {
  const { t } = useI18n();
  const rows: [string, string][] = [
    [t("cost.sum.base"), figures.base],
    [t("cost.sum.labor"), figures.labor],
    [t("cost.sum.electricity"), figures.electricity],
    [t("cost.sum.water"), figures.water],
    ...figures.expenses.map((e): [string, string] => [e.description, e.amount]),
    [t("cost.sum.additional"), figures.additional],
    [t("cost.sum.cost"), figures.cost],
    [t("cost.sum.margin"), figures.margin],
    [t("cost.sum.net"), figures.net],
    [t("cost.sum.iva", { rate: shiftDecimal(figures.iva_percent, 0) }), figures.iva],
  ];

  return (
    <div className="list">
      {rows.map(([label, amount], index) => (
        <div className="trow" key={index}>
          <span>{label}</span>
          <span className="num">{formatUnitMoney(amount)}</span>
        </div>
      ))}
      <div className="trow big">
        <span>{t("cost.sum.price")}</span>
        <span className="figure">{formatMoney(figures.price)}</span>
      </div>
    </div>
  );
}
