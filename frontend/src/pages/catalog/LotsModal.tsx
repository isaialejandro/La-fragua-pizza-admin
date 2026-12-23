/**
 * The lots of one ingredient: each delivery with its own quantity and expiry.
 *
 * A case of twelve today and three cartons next week are two lots of the same
 * ingredient, not two ingredients. The quantity of a lot never changes; a wrong
 * entry is deleted and typed again.
 */

import { useState } from "react";

import { useCreateLot, useDeleteLot, useSetLotActive, type LotInput } from "@/api/mutations";
import { useStockLots, type Ingredient, type StockLot } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { Icon } from "@/components/icons/Icon";
import { SmokeDialog } from "@/components/SmokeDialog";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { expiryKey, expiryTone, lotQuantity, today } from "@/lib/lots";
import { unitsFor } from "@/lib/units";
import { date, dateOrder, decimal, integer, range, required } from "@/lib/validate";

const REGISTER = "inventory.register_purchase";
const LOOSE = "";

function LotForm({
  opened,
  ingredient,
  onClose,
}: {
  opened: boolean;
  ingredient: Ingredient;
  onClose: () => void;
}) {
  const t = useT();
  const create = useCreateLot();
  const packages = ingredient.purchase_packages ?? [];
  const [draft, setDraft] = useState(() => ({
    package: LOOSE,
    count: "1",
    qty: "",
    unit: unitsFor(ingredient.base_unit).fallback,
    received_on: today(),
    expires_on: "",
  }));
  const packed = draft.package !== LOOSE;

  const check = useFieldCheck(
    {
      package_count: packed
        ? (required(draft.count) ?? integer(draft.count) ?? range(draft.count, 1, 1_000_000))
        : null,
      qty: packed
        ? null
        : (required(draft.qty) ?? decimal(draft.qty, 3) ?? range(draft.qty, 0.001, 99_999_999)),
      received_on: required(draft.received_on) ?? date(draft.received_on),
      expires_on:
        required(draft.expires_on) ??
        date(draft.expires_on) ??
        dateOrder(draft.received_on, draft.expires_on),
    },
    create.error,
    { qty: 3 },
  );

  function set(key: keyof typeof draft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit() {
    if (!check.passes()) return;

    const body: LotInput = {
      ingredient: ingredient.id,
      received_on: draft.received_on,
      expires_on: draft.expires_on,
      ...(packed
        ? { package: Number(draft.package), package_count: Number(draft.count) }
        : { qty: draft.qty.trim(), unit: draft.unit }),
    };
    create.mutate(body, { onSuccess: () => onClose() });
  }

  return (
    <FormModal
      opened={opened}
      title={t("lots.new")}
      error={create.error}
      pending={create.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="grid-form">
        <SelectField
          label={t("lots.arrivedAs")}
          value={draft.package}
          error={check.errorFor("package")}
          onChange={(event) => set("package", event.currentTarget.value)}
        >
          <option value={LOOSE}>{t("lots.loose")}</option>
          {packages.map((row) => (
            <option key={row.id} value={String(row.id)}>
              {row.label}
            </option>
          ))}
        </SelectField>

        {packed ? (
          <TextField
            label={t("lots.packageCount")}
            inputMode="numeric"
            required
            value={draft.count}
            error={check.errorFor("package_count")}
            onChange={(event) => set("count", event.currentTarget.value)}
          />
        ) : (
          <>
            <TextField
              label={t("catalog.packages.qty")}
              inputMode="decimal"
              required
              value={draft.qty}
              error={check.errorFor("qty")}
              onChange={(event) => set("qty", event.currentTarget.value)}
            />
            <SelectField
              label={t("catalog.packages.unit")}
              value={draft.unit}
              error={check.errorFor("unit")}
              onChange={(event) => set("unit", event.currentTarget.value)}
            >
              {unitsFor(ingredient.base_unit).units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </SelectField>
          </>
        )}

        <TextField
          type="date"
          label={t("lots.receivedOn")}
          required
          value={draft.received_on}
          error={check.errorFor("received_on")}
          onChange={(event) => set("received_on", event.currentTarget.value)}
        />
        <TextField
          type="date"
          label={t("lots.expiresOn")}
          required
          min={draft.received_on}
          value={draft.expires_on}
          error={check.errorFor("expires_on")}
          onChange={(event) => set("expires_on", event.currentTarget.value)}
        />
      </div>
    </FormModal>
  );
}

export interface LotsModalProps {
  opened: boolean;
  ingredient: Ingredient;
  onClose: () => void;
}

export function LotsModal({ opened, ingredient, onClose }: LotsModalProps) {
  const t = useT();
  const { locale } = useI18n();
  const { can } = useAuth();
  // shortcut: one page of 200 lots, page this list once an ingredient outgrows it.
  const query = useStockLots({ ingredient: ingredient.id, page_size: 200 });
  const setActive = useSetLotActive();
  const remove = useDeleteLot();
  const form = useDialog<never>();
  const [deleting, setDeleting] = useState<StockLot | undefined>(undefined);

  const rows = query.data?.rows ?? [];
  const day = (iso: string) =>
    formatDay(iso, locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <SmokeDialog
        open={opened && !form.open && deleting === undefined}
        onClose={onClose}
        title={t("lots.title", { name: ingredient.name })}
        wide
      >
        {can(REGISTER) ? (
          <div>
            <button type="button" className="btn primary" onClick={() => form.show()}>
              {t("lots.new")}
            </button>
          </div>
        ) : null}

        {query.isLoading ? <TableSkeleton rows={3} /> : null}
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
        {setActive.error ? (
          <div className="alert err" role="alert">
            {setActive.error.message}
          </div>
        ) : null}
        {query.isSuccess && rows.length === 0 ? <p className="hint">{t("lots.empty")}</p> : null}

        {rows.length > 0 ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("lots.expiresOn")}</th>
                  <th className="r">{t("catalog.packages.qty")}</th>
                  <th>{t("catalog.col.status")}</th>
                  <th>
                    <span className="sr">{t("catalog.col.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((lot) => (
                  <tr key={lot.id}>
                    <td data-label={t("lots.expiresOn")}>
                      <div>
                        {day(lot.expires_on)}
                        <span className="cell-sub">
                          {t("lots.receivedOn")} {day(lot.received_on)}
                        </span>
                      </div>
                    </td>
                    <td data-label={t("catalog.packages.qty")} className="r num">
                      {lotQuantity(lot)}
                    </td>
                    <td data-label={t("catalog.col.status")}>
                      <StatusBadge tone={expiryTone(lot)}>
                        {lot.active === false
                          ? t("lots.usedUp")
                          : t(expiryKey(lot.days_left), { days: Math.abs(lot.days_left) })}
                      </StatusBadge>
                    </td>
                    <td className="noLabel">
                      {can(REGISTER) ? (
                        <div className="acts">
                          <button
                            type="button"
                            className="btn"
                            disabled={setActive.isPending}
                            onClick={() =>
                              setActive.mutate({ id: lot.id, active: lot.active === false })
                            }
                          >
                            {lot.active === false ? t("lots.restore") : t("lots.markUsed")}
                          </button>
                          <button
                            type="button"
                            className="iconbtn"
                            aria-label={`${t("action.delete")}: ${day(lot.expires_on)}`}
                            onClick={() => setDeleting(lot)}
                          >
                            <Icon name="trash" />
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </SmokeDialog>

      {form.round > 0 ? (
        <LotForm key={form.round} opened={form.open} ingredient={ingredient} onClose={form.hide} />
      ) : null}

      <ConfirmDelete
        opened={deleting !== undefined}
        name={deleting ? `${lotQuantity(deleting)}, ${day(deleting.expires_on)}` : ""}
        error={remove.error}
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) });
        }}
        onClose={() => {
          setDeleting(undefined);
          remove.reset();
        }}
      />
    </>
  );
}
