/**
 * The lots of one ingredient: each delivery with its own quantity and expiry.
 *
 * A case of twelve today and three cartons next week are two lots of the same
 * ingredient, not two ingredients. Lots are not edited or deleted here: what is
 * left comes from the stock ledger.
 */

import { useState } from "react";

import { useCreateLot, type LotInput } from "@/api/mutations";
import { usePackages, useStockLots, type Ingredient, type StockLot } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { CreateButton } from "@/components/CreateButton";
import { DateField } from "@/components/DateField";
import { SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { SmokeDialog } from "@/components/SmokeDialog";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { expiryKey, expiryTone, isUsedUp, lotQuantity, today } from "@/lib/lots";
import { shiftDecimal, unitsFor } from "@/lib/units";
import { date, dateOrder, decimal, notFuture, integer, range, required } from "@/lib/validate";
import { PackageForm } from "./PackagesModal";
import { WasteForm } from "@/pages/inventory/WasteForm";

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
  // Asked for again: the row this dialog was opened from predates a package made here.
  const listed = usePackages(ingredient.id);
  const packages = listed.data?.rows ?? ingredient.purchase_packages ?? [];
  const added = useDialog<never>();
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
      received_on:
        required(draft.received_on) ??
        date(draft.received_on) ??
        notFuture(draft.received_on, today()),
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
    <>
      <FormModal
        opened={opened}
        title={t("lots.new")}
        error={create.error}
        pending={create.isPending}
        onSubmit={submit}
        onClose={onClose}
        watch={check.watch}
      >
        <div className="grid-form">
          <SelectField
            label={t("lots.arrivedAs")}
            value={draft.package}
            error={check.errorFor("package")}
            onChange={(event) => set("package", event.currentTarget.value)}
            action={
              <CreateButton
                permission="catalog.manage_products"
                label={t("catalog.packages.new")}
                onClick={() => added.show()}
              />
            }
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
              name="package_count"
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
                name="qty"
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

          <DateField
            label={t("lots.receivedOn")}
            required
            max={today()}
            value={draft.received_on}
            error={check.errorFor("received_on")}
            onChange={(value) => {
              set("received_on", value);
              check.touch("received_on");
            }}
          />
          <DateField
            label={t("lots.expiresOn")}
            required
            min={draft.received_on}
            value={draft.expires_on}
            error={check.errorFor("expires_on")}
            onChange={(value) => {
              set("expires_on", value);
              check.touch("expires_on");
            }}
          />
        </div>
      </FormModal>

      {added.round > 0 ? (
        <PackageForm
          key={added.round}
          opened={added.open}
          ingredient={ingredient}
          onCreated={(row) => set("package", String(row.id))}
          onClose={added.hide}
        />
      ) : null}
    </>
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
  const form = useDialog<never>();
  const wasting = useDialog<StockLot>();
  const canWaste = can("inventory.register_waste");
  // The server refuses a lot for these, so do not offer one.
  const takesStock = ingredient.active !== false && ingredient.is_tracked !== false;

  const rows = query.data?.rows ?? [];
  const day = (iso: string) =>
    formatDay(iso, locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <SmokeDialog
        open={opened && !form.open && !wasting.open}
        onClose={onClose}
        title={t("lots.title", { name: ingredient.name })}
        wide
      >
        {can(REGISTER) && takesStock ? (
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
        {query.isSuccess && rows.length === 0 ? <p className="hint">{t("lots.empty")}</p> : null}

        {rows.length > 0 ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("lots.expiresOn")}</th>
                  <th className="r">{t("catalog.packages.qty")}</th>
                  <th>{t("catalog.col.status")}</th>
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
                        {isUsedUp(lot)
                          ? t("lots.usedUp")
                          : t(expiryKey(lot.days_left), { days: Math.abs(lot.days_left) })}
                      </StatusBadge>
                      {canWaste && !isUsedUp(lot) && lot.days_left < 0 ? (
                        <button type="button" className="btn" onClick={() => wasting.show(lot)}>
                          {t("inv.ws.record")}
                        </button>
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

      {wasting.round > 0 && wasting.value ? (
        <WasteForm
          key={wasting.round}
          opened={wasting.open}
          start={{
            ingredient: String(ingredient.id),
            lot: String(wasting.value.id),
            qty: shiftDecimal(wasting.value.remaining, 0),
            unit: ingredient.base_unit,
            reason: "expired",
          }}
          onClose={wasting.hide}
        />
      ) : null}
    </>
  );
}
