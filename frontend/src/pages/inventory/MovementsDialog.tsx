/** What happened to one ingredient's stock, and the way to undo a mistake. */

import { useState } from "react";

import { useMovements, useReverseMovement, type Movement, type Stock } from "@/api/inventory";
import { newIdempotencyKey } from "@/api/mutations";
import { useAuth } from "@/auth/context";
import { SmokeDialog } from "@/components/SmokeDialog";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { quantity } from "@/lib/stock";

import { ConfirmAction } from "./ConfirmAction";

export function MovementsDialog({
  open,
  row,
  onClose,
}: {
  open: boolean;
  row: Stock;
  onClose: () => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  const { can } = useAuth();
  const query = useMovements(row.id);
  const reverse = useReverseMovement();
  const [asking, setAsking] = useState<{ id: number; key: string }>();

  const rows = query.data?.rows ?? [];
  const reversible = (movement: Movement) =>
    can("inventory.adjust_stock") &&
    !movement.source &&
    !movement.reverses &&
    !movement.reversed_by;

  function stop() {
    setAsking(undefined);
    reverse.reset();
  }

  return (
    <>
      <SmokeDialog
        open={open && !asking}
        onClose={onClose}
        title={t("inv.move.title", { name: row.ingredient_name })}
        wide
      >
        {query.isLoading ? <TableSkeleton rows={3} /> : null}
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
        {query.isSuccess && rows.length === 0 ? (
          <p className="hint">{t("inv.move.empty")}</p>
        ) : null}
        {rows.length > 0 ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("inv.date")}</th>
                  <th className="r">{t("inv.qty")}</th>
                  <th>{t("inv.note")}</th>
                  <th className="r">{t("inv.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((movement) => (
                  <tr key={movement.id}>
                    <td data-label={t("inv.date")}>
                      <div>
                        {t(`inv.move.${movement.movement_type}`)}
                        <span className="cell-sub">
                          {formatDay(movement.occurred_at.slice(0, 10), locale)}
                          {movement.actor_name ? ` · ${movement.actor_name}` : ""}
                        </span>
                      </div>
                    </td>
                    <td data-label={t("inv.qty")} className="r num">
                      {quantity(row.base_unit, movement.delta_base)}
                    </td>
                    <td data-label={t("inv.note")}>{movement.note}</td>
                    <td className="noLabel r">
                      {reversible(movement) ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => setAsking({ id: movement.id, key: newIdempotencyKey() })}
                        >
                          {t("inv.move.reverse")}
                        </button>
                      ) : movement.reversed_by ? (
                        <span className="hint">{t("inv.move.reversed")}</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </SmokeDialog>

      {asking ? (
        <ConfirmAction
          open
          title={t("inv.move.reverse")}
          reasonLabel={t("inv.move.reason")}
          error={reverse.error}
          pending={reverse.isPending}
          onConfirm={(note) => reverse.mutate({ ...asking, note }, { onSuccess: stop })}
          onClose={stop}
        />
      ) : null}
    </>
  );
}
