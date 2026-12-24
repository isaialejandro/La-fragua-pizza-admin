/** What was thrown away, and why. */

import { useState } from "react";

import { useCreateWaste, useStockRow, useStockSearch, type WasteInput } from "@/api/inventory";
import { useStockLots } from "@/api/queries";
import { Combobox } from "@/components/Combobox";
import { CreateButton } from "@/components/CreateButton";
import { DateField } from "@/components/DateField";
import { SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { useDialog } from "@/components/useDialog";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { occurredAt, today, isUsedUp, lotQuantity } from "@/lib/lots";
import { quantity } from "@/lib/stock";
import { placesOf, shiftDecimal, UNIT_SYMBOL, unitsFor, type EntryUnit } from "@/lib/units";
import { date, notFuture, decimal, maxLength, range, required } from "@/lib/validate";
import { IngredientForm } from "@/pages/catalog/IngredientForm";

const REASONS: readonly WasteInput["reason"][] = [
  "spoilage",
  "expired",
  "dropped",
  "prep_error",
  "overproduction",
  "quality",
  "theft",
  "internal_use",
];

/** What a form opened from an expired lot starts with. */
export interface WasteStart {
  ingredient: string;
  lot: string;
  qty: string;
  unit: string;
  reason: WasteInput["reason"];
}

export function WasteForm({
  opened,
  start,
  onClose,
}: {
  opened: boolean;
  start?: WasteStart;
  onClose: () => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  const create = useCreateWaste();
  const [draft, setDraft] = useState({
    ingredient: "",
    lot: "",
    qty: "",
    unit: "",
    reason: "",
    note: "",
    date: today(),
    ...start,
  });
  const added = useDialog<never>();
  const [search, setSearch] = useState("");
  const found = useStockSearch(search);
  const chosen = useStockRow(draft.ingredient).data;
  const lots = useStockLots(
    { ingredient: Number(draft.ingredient), page_size: 200 },
    draft.ingredient !== "",
  );
  const withStock = chosen ? (lots.data?.rows ?? []).filter((lot) => !isUsedUp(lot)) : [];
  const units = unitsFor(chosen?.base_unit ?? "each");
  const unit = (draft.unit || units.fallback) as WasteInput["unit"];

  const check = useFieldCheck(
    {
      ingredient: required(draft.ingredient),
      qty: required(draft.qty) ?? decimal(draft.qty, 3) ?? range(draft.qty, 0.001, 99_999_999),
      reason: required(draft.reason),
      note: maxLength(draft.note, 200),
      occurred_at: required(draft.date) ?? date(draft.date) ?? notFuture(draft.date, today()),
    },
    create.error,
    { qty: 3 },
  );

  // Said here in the reader's language; the server enforces it for every unit.
  const chosenLot = withStock.find((row) => String(row.id) === draft.lot);
  const available = chosenLot?.remaining ?? chosen?.on_hand;
  const tooMuch =
    available !== undefined && unit in UNIT_SYMBOL && decimal(draft.qty, 3) === null
      ? Number(shiftDecimal(draft.qty, placesOf(unit as EntryUnit))) > Number(available)
      : false;
  const overStock =
    tooMuch && chosen
      ? t("inv.ws.over", { qty: quantity(chosen.base_unit, available ?? "0") })
      : undefined;

  function set(key: keyof typeof draft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit() {
    if (!check.passes() || overStock) return;
    create.mutate(
      {
        ingredient: Number(draft.ingredient),
        qty: draft.qty.trim(),
        unit,
        reason: draft.reason as WasteInput["reason"],
        note: draft.note.trim(),
        ...occurredAt(draft.date),
        ...(draft.lot ? { lot: Number(draft.lot) } : {}),
      },
      { onSuccess: () => onClose() },
    );
  }

  return (
    <>
      <FormModal
        opened={opened}
        title={t("inv.ws.new")}
        error={create.error}
        pending={create.isPending}
        onSubmit={submit}
        onClose={onClose}
        watch={check.watch}
      >
        <div className="grid-form">
          <div className="wide">
            <Combobox
              label={t("inv.ingredient")}
              required
              name="ingredient"
              selectedLabel={chosen?.ingredient_name ?? ""}
              error={check.errorFor("ingredient")}
              action={
                <CreateButton
                  permission="catalog.manage_products"
                  label={t("catalog.ingredient.new")}
                  onClick={() => added.show()}
                />
              }
              hint={
                chosen
                  ? t("inv.ws.available", { qty: quantity(chosen.base_unit, chosen.on_hand) })
                  : undefined
              }
              options={(found.data?.rows ?? []).map((row) => ({
                value: String(row.id),
                label: row.ingredient_name,
              }))}
              searching={found.isFetching}
              onSearch={setSearch}
              onChange={(ingredient) =>
                setDraft((current) => ({ ...current, ingredient, lot: "", unit: "" }))
              }
            />
          </div>
          <div className="wide">
            <SelectField
              label={t("inv.ws.lot")}
              name="lot"
              value={draft.lot}
              error={check.errorFor("lot")}
              onChange={(event) => set("lot", event.currentTarget.value)}
            >
              <option value="">
                {t(draft.reason === "expired" ? "inv.ws.anyLot" : "inv.ws.anyGood")}
              </option>
              {withStock.map((lot) => (
                <option key={lot.id} value={String(lot.id)}>
                  {t("inv.ws.lotOption", {
                    received: formatDay(lot.received_on, locale),
                    date: formatDay(lot.expires_on, locale),
                    qty: lotQuantity(lot),
                  })}
                </option>
              ))}
            </SelectField>
          </div>
          <TextField
            label={t("inv.qty")}
            inputMode="decimal"
            required
            name="qty"
            value={draft.qty}
            error={overStock ?? check.errorFor("qty")}
            onChange={(event) => set("qty", event.currentTarget.value)}
          />
          <SelectField
            label={t("inv.unit")}
            name="unit"
            value={unit}
            error={check.errorFor("unit")}
            onChange={(event) => set("unit", event.currentTarget.value)}
          >
            {units.units.map((value) => (
              <option key={value} value={value}>
                {value in UNIT_SYMBOL ? UNIT_SYMBOL[value as keyof typeof UNIT_SYMBOL] : value}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t("inv.ws.reason")}
            required
            name="reason"
            value={draft.reason}
            error={check.errorFor("reason")}
            onChange={(event) => set("reason", event.currentTarget.value)}
          >
            <option value="">{t("inv.choose")}</option>
            {REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {t(`inv.reason.${reason}`)}
              </option>
            ))}
          </SelectField>
          <TextField
            label={t("inv.note")}
            name="note"
            value={draft.note}
            error={check.errorFor("note")}
            onChange={(event) => set("note", event.currentTarget.value)}
          />
          <DateField
            label={t("inv.date")}
            required
            max={today()}
            value={draft.date}
            error={check.errorFor("occurred_at")}
            onChange={(value) => {
              set("date", value);
              check.touch("occurred_at");
            }}
          />
        </div>
      </FormModal>

      {added.round > 0 ? (
        <IngredientForm
          key={added.round}
          opened={added.open}
          onCreated={(row) =>
            setDraft((current) => ({ ...current, ingredient: String(row.id), lot: "", unit: "" }))
          }
          onClose={added.hide}
        />
      ) : null}
    </>
  );
}
