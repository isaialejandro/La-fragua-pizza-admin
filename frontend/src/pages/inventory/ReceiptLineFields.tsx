/** One line of a bill, with its own rules and the body it becomes. */

import { useState } from "react";

import { useIngredients, type Ingredient } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { Combobox } from "@/components/Combobox";
import { CreateButton } from "@/components/CreateButton";
import { DateField } from "@/components/DateField";
import { CheckField, SelectField, TextField } from "@/components/Field";
import type { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { UNIT_SYMBOL, unitsFor } from "@/lib/units";

import { ARRIVAL_REASONS, damagedUnitOf, unitOf, type Line } from "./receiptLine";

export function ReceiptLineFields({
  line,
  number,
  ingredient,
  received,
  check,
  onChange,
  onAdd,
  onRemove,
}: {
  line: Line;
  number: number;
  ingredient: Ingredient | undefined;
  received: string;
  check: ReturnType<typeof useFieldCheck>;
  onChange: (patch: Partial<Line>) => void;
  /** Open the form for a new record; the bill owns it, outside its own form. */
  onAdd: (kind: "ingredient" | "package") => void;
  onRemove: (() => void) | undefined;
}) {
  const t = useT();
  const { can } = useAuth();
  const k = `l${line.key}_`;
  const [search, setSearch] = useState("");
  const found = useIngredients({
    page_size: 200,
    ordering: "name_es",
    active: true,
    ...(search ? { search } : {}),
  });
  const packages = (ingredient?.purchase_packages ?? []).filter((row) => row.active !== false);

  return (
    <fieldset className="content-stack line-set">
      <legend>{t("inv.rc.line", { n: number })}</legend>
      <div className="grid-form">
        <Combobox
          label={t("inv.ingredient")}
          required
          name={`${k}ingredient`}
          selectedLabel={ingredient?.name ?? ""}
          error={check.errorFor(`${k}ingredient`)}
          action={
            <CreateButton
              permission="catalog.manage_products"
              label={t("catalog.ingredient.new")}
              onClick={() => onAdd("ingredient")}
            />
          }
          options={(found.data?.rows ?? []).map((row) => ({
            value: String(row.id),
            label: row.name,
          }))}
          searching={found.isFetching}
          onSearch={setSearch}
          onChange={(value) => onChange({ ingredient: value, package: "", unit: "" })}
        />
        {ingredient && (packages.length > 0 || can("catalog.manage_products")) ? (
          <SelectField
            label={t("lots.arrivedAs")}
            action={
              <CreateButton
                permission="catalog.manage_products"
                label={t("catalog.packages.new")}
                onClick={() => onAdd("package")}
              />
            }
            name={`${k}package`}
            value={line.package}
            onChange={(event) => onChange({ package: event.currentTarget.value })}
          >
            <option value="">{t("lots.loose")}</option>
            {packages.map((row) => (
              <option key={row.id} value={String(row.id)}>
                {row.label}
              </option>
            ))}
          </SelectField>
        ) : null}
        {line.package ? (
          <TextField
            label={t("lots.packageCount")}
            inputMode="numeric"
            required
            name={`${k}count`}
            value={line.count}
            error={check.errorFor(`${k}count`)}
            onChange={(event) => onChange({ count: event.currentTarget.value })}
          />
        ) : (
          <>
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
              value={unitOf(line, ingredient)}
              onChange={(event) => onChange({ unit: event.currentTarget.value })}
            >
              {unitsFor(ingredient?.base_unit ?? "each").units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit in UNIT_SYMBOL ? UNIT_SYMBOL[unit as keyof typeof UNIT_SYMBOL] : unit}
                </option>
              ))}
            </SelectField>
          </>
        )}
        <TextField
          label={t("inv.rc.lineTotal")}
          inputMode="decimal"
          required
          name={`${k}amount`}
          value={line.amount}
          error={check.errorFor(`${k}amount`)}
          onChange={(event) => onChange({ amount: event.currentTarget.value })}
        />
        {ingredient?.is_tracked === false ? null : (
          <DateField
            label={t("lots.expiresOn")}
            required
            min={received}
            value={line.expires_on}
            error={check.errorFor(`${k}expires_on`)}
            onChange={(value) => {
              onChange({ expires_on: value });
              check.touch(`${k}expires_on`);
            }}
          />
        )}
      </div>
      {ingredient && ingredient.is_tracked !== false && can("inventory.register_waste") ? (
        <>
          <CheckField
            label={t("inv.rc.damaged")}
            checked={line.damaged}
            onChange={(damaged) => onChange({ damaged })}
          />
          {line.damaged ? (
            <div className="grid-form">
              <TextField
                label={t("inv.rc.damagedQty")}
                inputMode="decimal"
                required
                name={`${k}damaged_qty`}
                value={line.damaged_qty}
                error={check.errorFor(`${k}damaged_qty`)}
                onChange={(event) => onChange({ damaged_qty: event.currentTarget.value })}
              />
              <SelectField
                label={t("inv.unit")}
                name={`${k}damaged_unit`}
                value={damagedUnitOf(line, ingredient)}
                onChange={(event) => onChange({ damaged_unit: event.currentTarget.value })}
              >
                {unitsFor(ingredient.base_unit).units.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit in UNIT_SYMBOL ? UNIT_SYMBOL[unit as keyof typeof UNIT_SYMBOL] : unit}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label={t("inv.ws.reason")}
                name={`${k}damaged_reason`}
                value={line.damaged_reason}
                onChange={(event) => onChange({ damaged_reason: event.currentTarget.value })}
              >
                {ARRIVAL_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`inv.reason.${reason}`)}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={t("inv.note")}
                name={`${k}damaged_note`}
                value={line.damaged_note}
                error={check.errorFor(`${k}damaged_note`)}
                onChange={(event) => onChange({ damaged_note: event.currentTarget.value })}
              />
            </div>
          ) : null}
        </>
      ) : null}
      {onRemove ? (
        <div>
          <button type="button" className="btn" onClick={onRemove}>
            {t("inv.rc.removeLine", { n: number })}
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}
