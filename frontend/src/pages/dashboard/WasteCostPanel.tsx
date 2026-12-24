/** Money lost to waste. Real figures, unlike the rest of the preview Overview. */

import { useWasteSummary } from "@/api/inventory";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import { formatMoney } from "@/lib/format";

export function WasteCostPanel() {
  const t = useT();
  const query = useWasteSummary();
  const summary = query.data;
  const title = t("inv.ws.lost", { days: String(summary?.days ?? 30) });

  return (
    <section className="panel" aria-labelledby="waste-cost">
      <header>
        <div>
          <h2 id="waste-cost">{title}</h2>
          <p className="hint">{t("inv.ws.lostReal")}</p>
        </div>
        {summary ? <div className="figure">{formatMoney(summary.total)}</div> : null}
      </header>
      <div className="body">
        {query.isLoading ? <TableSkeleton /> : null}
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
        {summary?.by_reason.length === 0 ? <p className="hint">{t("inv.ws.lostNone")}</p> : null}
        {summary && summary.by_reason.length > 0 ? (
          <div className="tbl-wrap">
            <table className="tbl" aria-label={title}>
              <thead>
                <tr>
                  <th>{t("inv.ws.reason")}</th>
                  <th className="r">{t("inv.ws.cost")}</th>
                </tr>
              </thead>
              <tbody>
                {summary.by_reason.map((row) => (
                  <tr key={row.reason}>
                    <td data-label={t("inv.ws.reason")}>{t(`inv.reason.${row.reason}`)}</td>
                    <td data-label={t("inv.ws.cost")} className="r num">
                      {formatMoney(row.cost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
