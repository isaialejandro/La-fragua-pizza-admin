/** What was thrown away, and why. */

import { useState } from "react";

import { useCreateWaste, useStock, type WasteInput } from "@/api/inventory";
import { useStockLots } from "@/api/queries";
import { SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { isUsedUp, lotQuantity } from "@/lib/lots";
import { quantity } from "@/lib/stock";
import { placesOf, shiftDecimal, UNIT_SYMBOL, unitsFor, type EntryUnit } from "@/lib/units";
import { decimal, maxLength, range, required } from "@/lib/validate";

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

export function WasteForm({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useT();
  const { locale } = useI18n();
  const create = useCreateWaste();
  const stock = useStock().data?.rows ?? [];
  const [draft, setDraft] = useState({
    ingredient: "",
    lot: "",
    qty: "",
    unit: "",
    reason: "",
    note: "",
  });
  const chosen = stock.find((row) => String(row.id) === draft.ingredient);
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
        ...(draft.lot ? { lot: Number(draft.lot) } : {}),
      },
      { onSuccess: () => onClose() },
    );
  }

  return (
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
        <SelectField
          label={t("inv.ingredient")}
          required
          name="ingredient"
          value={draft.ingredient}
          error={check.errorFor("ingredient")}
          hint={
            chosen
              ? t("inv.ws.available", { qty: quantity(chosen.base_unit, chosen.on_hand) })
              : undefined
          }
          onChange={(event) => {
            const ingredient = event.currentTarget.value;
            setDraft((current) => ({ ...current, ingredient, lot: "", unit: "" }));
          }}
        >
          <option value="">{t("inv.choose")}</option>
          {stock.map((row) => (
            <option key={row.id} value={String(row.id)}>
              {row.ingredient_name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t("inv.ws.lot")}
          name="lot"
          value={draft.lot}
          error={check.errorFor("lot")}
          onChange={(event) => set("lot", event.currentTarget.value)}
        >
          <option value="">{t("inv.ws.anyLot")}</option>
          {withStock.map((lot) => (
            <option key={lot.id} value={String(lot.id)}>
              {t("inv.ws.lotOption", {
                date: formatDay(lot.expires_on, locale),
                qty: lotQuantity(lot),
              })}
            </option>
          ))}
        </SelectField>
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
      </div>
    </FormModal>
  );
}
