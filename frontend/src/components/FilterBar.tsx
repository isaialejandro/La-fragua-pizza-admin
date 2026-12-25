/** A list's filters: one removable chip each, and a form to add or change one. */

import { useState, type SyntheticEvent } from "react";

import { DateField } from "@/components/DateField";
import { CheckField, SelectField, TextField } from "@/components/Field";
import { Icon } from "@/components/icons/Icon";
import { useI18n, useT } from "@/i18n/context";
import {
  DATE_PRESETS,
  formatFilter,
  isValidValue,
  MAX_FILTERS,
  OPERATORS,
  parseFilter,
  type Condition,
  type FilterKind,
  type Operator,
} from "@/lib/filters";
import { formatDay } from "@/lib/format";

export interface FilterField {
  field: string;
  label: string;
  kind: FilterKind;
  /** What a `choice` or `record` field can be. */
  options?: readonly { value: string; label: string }[];
}

export interface FilterBarProps {
  fields: readonly FilterField[];
  filters: readonly string[];
  onChange: (filters: string[]) => void;
}

const FULL_DAY = { day: "numeric", month: "short", year: "numeric" } as const;

const firstOperator = (kind: FilterKind): Operator => OPERATORS[kind][0];

const emptyValue = (operator: Operator) =>
  operator === "range" ? "," : operator === "is" ? "true" : operator === "preset" ? "today" : "";

function useDescribe(fields: readonly FilterField[]) {
  const { t, locale } = useI18n();

  return ({ field, operator, value }: Condition): string => {
    const { label = field, kind, options } = fields.find((item) => item.field === field) ?? {};
    const name = `${label}: `;
    if (operator === "is") return name + t(value === "true" ? "filter.yes" : "filter.no");
    if (operator === "preset") {
      const preset = DATE_PRESETS.find((item) => item === value) ?? "today";
      return name + t(`filter.preset.${preset}`);
    }
    if (operator === "range") {
      const [from = "", to = ""] = value
        .split(",")
        .map((bound) => (bound && kind === "date" ? formatDay(bound, locale, FULL_DAY) : bound));
      if (!to) return name + t("filter.from", { from });
      return name + (from ? t("filter.between", { from, to }) : t("filter.upTo", { to }));
    }
    const shown =
      operator === "in" || operator === "not_in"
        ? value
            .split(",")
            .map((id) => options?.find((option) => option.value === id)?.label ?? id)
            .join(", ")
        : value;
    return `${name}${t(`filter.op.${operator}`)} ${shown}`.trim();
  };
}

/** The control that suits the field and the operator. */
function ValueInput({
  field,
  operator,
  value,
  onChange,
}: {
  field: FilterField;
  operator: Operator;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const quantityHint = field.kind === "quantity" ? t("filter.quantityHint") : undefined;

  if (operator === "empty") return null;

  if (operator === "is" || operator === "preset") {
    return (
      <SelectField
        label={t("filter.value")}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {operator === "is" ? (
          <>
            <option value="true">{t("filter.yes")}</option>
            <option value="false">{t("filter.no")}</option>
          </>
        ) : (
          DATE_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {t(`filter.preset.${preset}`)}
            </option>
          ))
        )}
      </SelectField>
    );
  }

  if (operator === "range") {
    const [from = "", to = ""] = value.split(",");
    return field.kind === "date" ? (
      <>
        <DateField
          label={t("filter.min")}
          value={from}
          {...(to ? { max: to } : {})}
          onChange={(day) => onChange(`${day},${to}`)}
        />
        <DateField
          label={t("filter.max")}
          value={to}
          {...(from ? { min: from } : {})}
          onChange={(day) => onChange(`${from},${day}`)}
        />
      </>
    ) : (
      <>
        <TextField
          label={t("filter.min")}
          inputMode="decimal"
          hint={quantityHint}
          value={from}
          onChange={(event) =>
            onChange(`${event.currentTarget.value.replaceAll(",", "").trim()},${to}`)
          }
        />
        <TextField
          label={t("filter.max")}
          inputMode="decimal"
          value={to}
          onChange={(event) =>
            onChange(`${from},${event.currentTarget.value.replaceAll(",", "").trim()}`)
          }
        />
      </>
    );
  }

  if (operator === "in" || operator === "not_in") {
    const chosen = value.split(",").filter(Boolean);
    return (
      <fieldset className="filter-options">
        <legend>{t("filter.value")}</legend>
        {(field.options ?? []).map((option) => (
          <CheckField
            key={option.value}
            label={option.label}
            checked={chosen.includes(option.value)}
            onChange={(checked) =>
              onChange(
                (checked
                  ? [...chosen, option.value]
                  : chosen.filter((item) => item !== option.value)
                ).join(","),
              )
            }
          />
        ))}
      </fieldset>
    );
  }

  return (
    <TextField
      label={t("filter.value")}
      hint={quantityHint}
      value={value}
      {...(field.kind === "quantity" ? { inputMode: "decimal" as const } : {})}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

function FilterForm({
  fields,
  initial,
  onApply,
  onCancel,
}: {
  fields: readonly [FilterField, ...FilterField[]];
  initial: Condition | undefined;
  onApply: (condition: Condition) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const start = (field: FilterField): Condition => {
    const operator = firstOperator(field.kind);
    return { field: field.field, operator, value: emptyValue(operator) };
  };
  const [draft, setDraft] = useState(() => initial ?? start(fields[0]));
  const [refused, setRefused] = useState(false);
  const field = fields.find((item) => item.field === draft.field) ?? fields[0];

  function change(next: Condition) {
    setRefused(false);
    setDraft(next);
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (isValidValue(field.kind, draft.operator, draft.value)) onApply(draft);
    else setRefused(true);
  }

  return (
    <form className="filter-form" aria-label={t("filter.add")} onSubmit={submit} noValidate>
      <SelectField
        autoFocus
        label={t("filter.field")}
        value={field.field}
        onChange={(event) => {
          const next = fields.find((item) => item.field === event.currentTarget.value);
          if (next) change(start(next));
        }}
      >
        {fields.map((item) => (
          <option key={item.field} value={item.field}>
            {item.label}
          </option>
        ))}
      </SelectField>
      {OPERATORS[field.kind].length > 1 ? (
        <SelectField
          label={t("filter.condition")}
          value={draft.operator}
          onChange={(event) => {
            const operator = event.currentTarget.value as Operator;
            const keeps = operator === "in" || operator === "not_in";
            change({ ...draft, operator, value: keeps ? draft.value : emptyValue(operator) });
          }}
        >
          {OPERATORS[field.kind].map((operator) => (
            <option key={operator} value={operator}>
              {t(`filter.op.${operator}`)}
            </option>
          ))}
        </SelectField>
      ) : null}
      <ValueInput
        field={field}
        operator={draft.operator}
        value={draft.value}
        onChange={(value) => change({ ...draft, value })}
      />
      {refused ? (
        <p className="err" role="alert">
          {t(field.kind === "quantity" ? "filter.invalidQuantity" : "filter.invalid")}
        </p>
      ) : null}
      <div className="filter-form-actions">
        <button type="submit" className="btn primary">
          {t("filter.apply")}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t("filter.cancel")}
        </button>
      </div>
    </form>
  );
}

export function FilterBar({ fields, filters, onChange }: FilterBarProps) {
  const t = useT();
  const describe = useDescribe(fields);
  // The filter being changed, `filters.length` for a new one, null for none.
  const [editing, setEditing] = useState<number | null>(null);
  const [firstField, ...otherFields] = fields;
  const kinds = Object.fromEntries(fields.map((item) => [item.field, item.kind]));
  const conditions = filters.map((filter) => parseFilter(filter, kinds));

  if (!firstField) return null;

  return (
    <div className="filter-bar">
      <div className="filter-chips">
        {conditions.map((condition, index) => {
          if (!condition) return null;
          const text = describe(condition);
          return (
            <span key={`${index}-${filters[index]}`} className="filter-chip">
              <button
                type="button"
                className="chip"
                aria-label={t("filter.edit", { filter: text })}
                aria-expanded={editing === index}
                onClick={() => setEditing(index)}
              >
                {text}
              </button>
              <button
                type="button"
                className="iconbtn"
                aria-label={t("filter.remove", { filter: text })}
                onClick={() => {
                  setEditing(null);
                  onChange(filters.filter((_, other) => other !== index));
                }}
              >
                <Icon name="close" size="1rem" />
              </button>
            </span>
          );
        })}
        {filters.length < MAX_FILTERS ? (
          <button
            type="button"
            className="btn"
            aria-expanded={editing === filters.length}
            onClick={() => setEditing(filters.length)}
          >
            <Icon name="filter" size="1rem" />
            {t("filter.add")}
          </button>
        ) : null}
      </div>

      {editing === null ? null : (
        <FilterForm
          key={editing}
          fields={[firstField, ...otherFields]}
          initial={conditions[editing] ?? undefined}
          onCancel={() => setEditing(null)}
          onApply={(condition) => {
            const next = [...filters];
            next[editing] = formatFilter(condition);
            setEditing(null);
            onChange(next);
          }}
        />
      )}
    </div>
  );
}
