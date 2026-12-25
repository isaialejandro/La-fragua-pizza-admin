/** A sale product with its costs. The server works out the figures as they are typed. */

import { useEffect, useState } from "react";

import {
  CATEGORIES,
  useExpenseTypes,
  usePreview,
  useSaveSaleProduct,
  type MenuCategory,
  type SaleProduct,
  type SaleProductInput,
} from "@/api/sales";
import { CheckField, SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { ErrorState } from "@/components/StateMessage";
import { useDialog } from "@/components/useDialog";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { unitsFor } from "@/lib/units";
import { IngredientForm } from "@/pages/catalog/IngredientForm";

import { BreakdownList } from "./BreakdownList";
import { CostLineFields } from "./CostLineFields";
import { draftErrors, newLine, toBody, toDraft, type LineDraft, type ProductDraft } from "./draft";
import { ExpenseTypeForm } from "./ExpenseTypeForm";

const SETTLE_MS = 400;

/** The body once typing pauses, or null while a field is wrong. */
function useSettled(body: SaleProductInput | null): SaleProductInput | null {
  const text = JSON.stringify(body);
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return JSON.parse(settled) as SaleProductInput | null;
}

export function ProductForm({
  opened,
  product,
  onClose,
}: {
  opened: boolean;
  product?: SaleProduct | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const save = useSaveSaleProduct();
  const types = useExpenseTypes();
  const [draft, setDraft] = useState(() => toDraft(product));
  const added = useDialog<{ kind: "ingredient" | "expense"; line: number }>();

  const codes = draftErrors(draft);
  const check = useFieldCheck(codes, save.error, { kwh: 3, water_litres: 3, markup_percent: 2 });
  // A name is not needed to work out a price.
  const costed = Object.entries(codes).every(([field, code]) => field === "name" || !code);
  const { name: _name, ...costs } = toBody(draft);
  const body = useSettled(costed ? { ...costs, name: "" } : null);
  const preview = usePreview(body);

  const set = (patch: Partial<ProductDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const change = (key: number, patch: Partial<LineDraft>) =>
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    }));

  const add = (patch: Partial<LineDraft>) =>
    setDraft((current) => ({
      ...current,
      lines: [
        ...current.lines,
        newLine(Math.max(-1, ...current.lines.map((line) => line.key)) + 1, patch),
      ],
    }));

  function submit() {
    if (!check.passes()) return;
    save.mutate({ id: product?.id, body: toBody(draft) }, { onSuccess: () => onClose() });
  }

  const number = (
    key: "batchYield" | "laborMinutes" | "kwh" | "waterLitres" | "markup",
    name: string,
    label: MessageKey,
    hint?: MessageKey,
  ) => (
    <TextField
      label={t(label)}
      hint={hint ? t(hint) : undefined}
      inputMode="decimal"
      required={key !== "markup"}
      name={name}
      value={draft[key]}
      error={check.errorFor(name)}
      onChange={(event) => set({ [key]: event.currentTarget.value })}
    />
  );

  return (
    <>
      <FormModal
        opened={opened}
        title={product ? product.name : t("cost.newProduct")}
        error={save.error}
        pending={save.isPending}
        onSubmit={submit}
        onClose={onClose}
        watch={check.watch}
      >
        <div className="grid-form">
          <TextField
            label={t("cost.name")}
            capitalize
            required
            maxLength={100}
            name="name"
            value={draft.name}
            error={check.errorFor("name")}
            onChange={(event) => set({ name: event.currentTarget.value })}
          />
          <SelectField
            label={t("cost.category")}
            name="category"
            value={draft.category}
            onChange={(event) => set({ category: event.currentTarget.value as MenuCategory })}
          >
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {t(`pos.category.${category}`)}
              </option>
            ))}
          </SelectField>
          {number("batchYield", "batch_yield", "cost.yield")}
          {number("laborMinutes", "labor_minutes", "cost.laborMinutes")}
          {number("kwh", "kwh", "cost.kwh")}
          {number("waterLitres", "water_litres", "cost.waterLitres")}
          {number("markup", "markup_percent", "cost.markup", "cost.markupHint")}
        </div>
        <CheckField
          label={t("cost.available")}
          checked={draft.available}
          onChange={(available) => set({ available })}
        />
        <CheckField
          label={t("cost.active")}
          checked={draft.active}
          onChange={(active) => set({ active })}
        />

        {draft.lines.map((line, index) => (
          <CostLineFields
            key={line.key}
            line={line}
            number={index + 1}
            expenseTypes={types.data?.rows ?? []}
            check={check}
            onChange={(patch) => change(line.key, patch)}
            onAdd={(kind) => added.show({ kind, line: line.key })}
            onRemove={() => set({ lines: draft.lines.filter((other) => other.key !== line.key) })}
          />
        ))}
        {check.errorFor("cost_lines") ? (
          <p className="alert err" role="alert">
            {t("cost.linesRefused")}
          </p>
        ) : null}
        <div className="toolbar">
          <button type="button" className="btn" onClick={() => add({ from: "ingredient" })}>
            {t("cost.addIngredient")}
          </button>
          <button type="button" className="btn" onClick={() => add({})}>
            {t("cost.addLine")}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => add({ kind: "expense", basis: "batch" })}
          >
            {t("cost.addExpense")}
          </button>
        </div>

        <section aria-live="polite" aria-busy={preview.isFetching}>
          <h3 className="lbl">{t("cost.summary")}</h3>
          {!costed ? (
            <p className="hint">{t("cost.fixFields")}</p>
          ) : preview.isError ? (
            <ErrorState error={preview.error} />
          ) : preview.data?.computed ? (
            <BreakdownList figures={preview.data.computed} />
          ) : preview.isSuccess ? (
            <p className="hint">{t("cost.missingParams")}</p>
          ) : null}
        </section>
      </FormModal>

      {added.value?.kind === "ingredient" ? (
        <IngredientForm
          key={added.round}
          opened={added.open}
          onCreated={(row) => {
            if (!added.value) return;
            change(added.value.line, {
              ingredient: String(row.id),
              ingredientName: row.name,
              baseUnit: row.base_unit,
              unit: unitsFor(row.base_unit).fallback,
            });
          }}
          onClose={added.hide}
        />
      ) : null}
      {added.value?.kind === "expense" ? (
        <ExpenseTypeForm
          key={added.round}
          opened={added.open}
          onCreated={(row) => {
            if (added.value) change(added.value.line, { expenseType: String(row.id) });
          }}
          onClose={added.hide}
        />
      ) : null}
    </>
  );
}
