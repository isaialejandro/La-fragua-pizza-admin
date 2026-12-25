/** One cost of a product: pesos, or an ingredient and how much of it. */

import { useState } from "react";

import { useIngredients } from "@/api/queries";
import type { ExpenseType } from "@/api/sales";
import { Combobox } from "@/components/Combobox";
import { CreateButton } from "@/components/CreateButton";
import { SelectField, TextField } from "@/components/Field";
import type { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { UNIT_SYMBOL, unitsFor } from "@/lib/units";

import type { LineDraft } from "./draft";

export function CostLineFields({
  line,
  number,
  expenseTypes,
  check,
  onChange,
  onAdd,
  onRemove,
}: {
  line: LineDraft;
  number: number;
  expenseTypes: readonly ExpenseType[];
  check: ReturnType<typeof useFieldCheck>;
  onChange: (patch: Partial<LineDraft>) => void;
  /** Open the form for a new record; the product form owns it. */
  onAdd: (kind: "ingredient" | "expense") => void;
  onRemove: () => void;
}) {
  const t = useT();
  const k = `l${line.key}_`;

  return (
    <fieldset className="content-stack line-set">
      <legend>
        {t(line.kind === "base" ? "cost.baseLine" : "cost.expenseLine", { n: number })}
      </legend>
      <div className="grid-form">
        {line.kind === "expense" ? (
          <SelectField
            label={t("cost.expenseType")}
            required
            name={`${k}expense`}
            value={line.expenseType}
            error={check.errorFor(`${k}expense`)}
            action={
              <CreateButton
                permission="sales.manage_costing"
                label={t("cost.newExpenseType")}
                onClick={() => onAdd("expense")}
              />
            }
            onChange={(event) => onChange({ expenseType: event.currentTarget.value })}
          >
            <option value="">{t("inv.choose")}</option>
            {expenseTypes
              .filter((type) => type.active || String(type.id) === line.expenseType)
              .map((type) => (
                <option key={type.id} value={String(type.id)}>
                  {type.name}
                </option>
              ))}
          </SelectField>
        ) : null}
        {line.from === "ingredient" ? (
          <IngredientInputs line={line} check={check} onChange={onChange} onAdd={onAdd} />
        ) : (
          <>
            {line.kind === "base" ? (
              <TextField
                label={t("cost.description")}
                capitalize
                required
                maxLength={100}
                name={`${k}description`}
                value={line.description}
                error={check.errorFor(`${k}description`)}
                onChange={(event) => onChange({ description: event.currentTarget.value })}
              />
            ) : null}
            <TextField
              label={t("cost.amount")}
              inputMode="decimal"
              required
              name={`${k}amount`}
              value={line.amount}
              error={check.errorFor(`${k}amount`)}
              onChange={(event) => onChange({ amount: event.currentTarget.value })}
            />
          </>
        )}
        <SelectField
          label={t("cost.per")}
          name={`${k}basis`}
          value={line.basis}
          onChange={(event) => onChange({ basis: event.currentTarget.value as LineDraft["basis"] })}
        >
          <option value="unit">{t("cost.perUnit")}</option>
          <option value="batch">{t("cost.perBatch")}</option>
        </SelectField>
      </div>
      <button type="button" className="btn ghost" onClick={onRemove}>
        {t("cost.removeLine", { n: number })}
      </button>
    </fieldset>
  );
}

/** Its own component, so only a line that needs the picker asks for ingredients. */
function IngredientInputs({
  line,
  check,
  onChange,
  onAdd,
}: Pick<Parameters<typeof CostLineFields>[0], "line" | "check" | "onChange" | "onAdd">) {
  const t = useT();
  const k = `l${line.key}_`;
  const [search, setSearch] = useState("");
  const found = useIngredients({
    page_size: 200,
    ordering: "name_es",
    active: true,
    ...(search ? { search } : {}),
  });
  const rows = found.data?.rows ?? [];

  return (
    <>
      <Combobox
        label={t("inv.ingredient")}
        required
        name={`${k}ingredient`}
        selectedLabel={line.ingredientName}
        error={check.errorFor(`${k}ingredient`)}
        action={
          <CreateButton
            permission="catalog.manage_products"
            label={t("catalog.ingredient.new")}
            onClick={() => onAdd("ingredient")}
          />
        }
        options={rows.map((row) => ({ value: String(row.id), label: row.name }))}
        searching={found.isFetching}
        onSearch={setSearch}
        onChange={(value) => {
          const row = rows.find((candidate) => String(candidate.id) === value);
          if (!row) return;
          onChange({
            ingredient: value,
            ingredientName: row.name,
            baseUnit: row.base_unit,
            unit: unitsFor(row.base_unit).fallback,
          });
        }}
      />
      <TextField
        label={t("inv.qty")}
        inputMode="decimal"
        required
        name={`${k}qty`}
        value={line.qty}
        error={check.errorFor(`${k}qty`)}
        onChange={(event) => onChange({ qty: event.currentTarget.value })}
      />
      <SelectField
        label={t("inv.unit")}
        name={`${k}unit`}
        value={line.unit}
        disabled={line.ingredient === ""}
        onChange={(event) => onChange({ unit: event.currentTarget.value })}
      >
        {(line.ingredient ? unitsFor(line.baseUnit).units : []).map((unit) => (
          <option key={unit} value={unit}>
            {unit in UNIT_SYMBOL ? UNIT_SYMBOL[unit as keyof typeof UNIT_SYMBOL] : unit}
          </option>
        ))}
      </SelectField>
    </>
  );
}
