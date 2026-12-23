/** One recorded bill, and voiding it. */

import { useState } from "react";

import { useVoidReceipt, type Receipt } from "@/api/inventory";
import { newIdempotencyKey } from "@/api/mutations";
import { useAuth } from "@/auth/context";
import { SmokeDialog } from "@/components/SmokeDialog";
import { useT } from "@/i18n/context";
import { formatMoney } from "@/lib/format";
import { quantity } from "@/lib/stock";

import { ConfirmAction } from "./ConfirmAction";

export function ReceiptDialog({
  open,
  receipt,
  onClose,
}: {
  open: boolean;
  receipt: Receipt;
  onClose: () => void;
}) {
  const t = useT();
  const { can } = useAuth();
  const voiding = useVoidReceipt();
  const [asking, setAsking] = useState<string>();

  function stop() {
    setAsking(undefined);
    voiding.reset();
  }

  return (
    <>
      <SmokeDialog
        open={open && !asking}
        onClose={onClose}
        title={t("inv.rc.title", { name: receipt.supplier_name })}
        {...(receipt.note ? { subtitle: receipt.note } : {})}
        wide
      >
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("inv.ingredient")}</th>
                <th className="r">{t("inv.qty")}</th>
                <th className="r">{t("inv.rc.lineTotal")}</th>
              </tr>
            </thead>
            <tbody>
              {receipt.lines.map((line) => (
                <tr key={line.id}>
                  <td data-label={t("inv.ingredient")}>{line.ingredient_name}</td>
                  <td data-label={t("inv.qty")} className="r num">
                    {quantity(line.base_unit, line.qty_base)}
                  </td>
                  <td data-label={t("inv.rc.lineTotal")} className="r num">
                    {line.line_total === null ? "—" : formatMoney(line.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {can("inventory.adjust_stock") && !receipt.voided_at ? (
          <div>
            <button type="button" className="btn" onClick={() => setAsking(newIdempotencyKey())}>
              {t("inv.rc.void")}
            </button>
          </div>
        ) : null}
      </SmokeDialog>

      {asking ? (
        <ConfirmAction
          open
          title={t("inv.rc.void")}
          reasonLabel={t("inv.rc.voidReason")}
          error={voiding.error}
          pending={voiding.isPending}
          onConfirm={(note) =>
            voiding.mutate(
              { id: receipt.id, key: asking, note },
              {
                onSuccess: () => {
                  stop();
                  onClose();
                },
              },
            )
          }
          onClose={stop}
        />
      ) : null}
    </>
  );
}
