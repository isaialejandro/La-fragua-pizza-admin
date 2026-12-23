/** One line of a bill, with its own rules and the body it becomes. */

import type { Ingredient } from "@/api/queries";
import { DateField } from "@/components/DateField";
import { SelectField, TextField } from "@/components/Field";
import type { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { UNIT_SYMBOL, unitsFor } from "@/lib/units";

import { unitOf, type Line } from "./receiptLine";

export function ReceiptLineFields({
  line,
  number,
  ingredients,
  ingredient,
  received,
  check,
  onChange,
  onRemove,
}: {
  line: Line;
  number: number;
  ingredients: readonly Ingredient[];
  ingredient: Ingredient | undefined;
  received: string;
  check: ReturnType<typeof useFieldCheck>;
  onChange: (patch: Partial<Line>) => void;
  onRemove: (() => void) | undefined;
}) {
  const t = useT();
  const k = `l${line.key}_`;
  const packages = (ingredient?.purchase_packages ?? []).filter((row) => row.active !== false);

  return (
    <fieldset className="content-stack line-set">
      <legend>{t("inv.rc.line", { n: number })}</legend>
      <div className="grid-form">
        <SelectField
          label={t("inv.ingredient")}
          required
          name={`${k}ingredient`}
          value={line.ingredient}
          error={check.errorFor(`${k}ingredient`)}
          onChange={(event) =>
            onChange({ ingredient: event.currentTarget.value, package: "", unit: "" })
          }
        >
          <option value="">{t("inv.choose")}</option>
          {ingredients.map((row) => (
            <option key={row.id} value={String(row.id)}>
              {row.name}
            </option>
          ))}
        </SelectField>
        {packages.length > 0 ? (
          <SelectField
            label={t("lots.arrivedAs")}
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
