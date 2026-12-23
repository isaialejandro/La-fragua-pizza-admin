/**
 * Create or edit an ingredient.
 *
 * One component for both, because the fields, the validation and the error
 * mapping are identical and the only difference is which mutation runs and
 * what the dialog is called. Two components would be two places to add the
 * next field to.
 *
 * Quantities stay strings end to end. The contract types them as strings
 * because they are Decimals on the server, and putting them through a JS
 * number here would reintroduce exactly the float error the backend is careful
 * to avoid -- so the inputs are text, and the server does the arithmetic.
 */

import { useState } from "react";

import { useCreateIngredient, useUpdateIngredient, type IngredientInput } from "@/api/mutations";
import {
  useBrands,
  useCategories,
  type BaseUnit,
  type Brand,
  type Category,
  type Ingredient,
} from "@/api/queries";
import { useAuth } from "@/auth/context";
import { CheckField, SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { Icon } from "@/components/icons/Icon";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { capitalizeFirst } from "@/lib/text";
import { formatDecimalString, formatUnitMoney } from "@/lib/format";
import { ENTRY_UNITS, placesOf, shiftDecimal, UNIT_SYMBOL, type EntryUnit } from "@/lib/units";
import { decimal, maxWhole, range, required, type ErrorCode } from "@/lib/validate";
import { GroupForm } from "./GroupForm";
import { BRAND, CATEGORY, type GroupKind } from "./groupKinds";

const UNIT_LABEL_KEY: Record<BaseUnit, MessageKey> = {
  g: "unit.g",
  ml: "unit.ml",
  each: "unit.each",
};

/** The form's own shape: every field a string or a boolean, as typed. */
interface Draft {
  name: string;
  category: string | null;
  brand: string | null;
  base_unit: BaseUnit;
  /** The unit the cost and the two levels are typed in. */
  entry_unit: EntryUnit;
  density_g_per_ml: string;
  catch_weight: boolean;
  current_unit_cost: string;
  par_qty_base: string;
  min_on_hand_base: string;
  is_tracked: boolean;
  is_produced: boolean;
  active: boolean;
}

const EMPTY: Draft = {
  name: "",
  category: null,
  brand: null,
  base_unit: "g",
  entry_unit: "kg",
  density_g_per_ml: "",
  catch_weight: false,
  current_unit_cost: "0",
  par_qty_base: "0",
  min_on_hand_base: "0",
  is_tracked: true,
  is_produced: false,
  active: true,
};

function idText(id: number | null | undefined): string | null {
  return id === null || id === undefined ? null : String(id);
}

function toDraft(row: Ingredient): Draft {
  const entry = ENTRY_UNITS[row.base_unit][0] ?? "each";
  const places = placesOf(entry);

  return {
    entry_unit: entry,
    name: capitalizeFirst(row.name),
    category: idText(row.category),
    brand: idText(row.brand),
    base_unit: row.base_unit,
    density_g_per_ml: row.density_g_per_ml ?? "",
    catch_weight: row.catch_weight ?? false,
    // Stored per gram or millilitre; shown per kilo or litre.
    current_unit_cost: shiftDecimal(row.current_unit_cost ?? "0", places),
    par_qty_base: shiftDecimal(row.par_qty_base ?? "0", -places),
    min_on_hand_base: shiftDecimal(row.min_on_hand_base ?? "0", -places),
    is_tracked: row.is_tracked ?? true,
    is_produced: row.is_produced ?? false,
    active: row.active ?? true,
  };
}

/** Decimal places of the server's columns. */
const PLACES = {
  density_g_per_ml: 5,
  current_unit_cost: 6,
  par_qty_base: 3,
  min_on_hand_base: 3,
} as const;

function codesFor(draft: Draft): Record<string, ErrorCode | null> {
  const amount = (value: string, places: number, digits: number) =>
    required(value) ?? decimal(value, places) ?? maxWhole(value, digits);
  // The server's columns. A level holds 11 whole digits of g, so 8 of kg.
  const levelDigits = 11 - placesOf(draft.entry_unit);
  return {
    name: required(draft.name),
    density_g_per_ml:
      decimal(draft.density_g_per_ml, PLACES.density_g_per_ml) ??
      range(draft.density_g_per_ml || "1", 0.00001, 999.99999),
    current_unit_cost: amount(draft.current_unit_cost, PLACES.current_unit_cost, 10),
    par_qty_base: amount(draft.par_qty_base, PLACES.par_qty_base, levelDigits),
    min_on_hand_base: amount(draft.min_on_hand_base, PLACES.min_on_hand_base, levelDigits),
  };
}

/**
 * An empty optional decimal is sent as null, not as "".
 *
 * The server refuses "" for a nullable DecimalField, and "no density" is a
 * real state for anything that is not a weighed liquid.
 */
function decimalOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function toPayload(draft: Draft): IngredientInput {
  return {
    name: draft.name,
    category: draft.category === null ? null : Number(draft.category),
    brand: draft.brand === null ? null : Number(draft.brand),
    base_unit: draft.base_unit,
    entry_unit: draft.entry_unit,
    // Hidden where they cannot apply, so a leftover value is not sent either.
    density_g_per_ml: draft.base_unit === "each" ? null : decimalOrNull(draft.density_g_per_ml),
    catch_weight: draft.base_unit === "each" && draft.catch_weight,
    current_unit_cost: draft.current_unit_cost.trim(),
    par_qty_base: draft.par_qty_base.trim(),
    min_on_hand_base: draft.min_on_hand_base.trim(),
    is_tracked: draft.is_tracked,
    is_produced: draft.is_produced,
    active: draft.active,
  };
}

export interface IngredientFormProps {
  opened: boolean;
  /** The row being edited, or undefined to create a new one. */
  ingredient?: Ingredient | undefined;
  onClose: () => void;
}

export function IngredientForm({ opened, ingredient, onClose }: IngredientFormProps) {
  const t = useT();
  const { can } = useAuth();
  const categories = useCategories({ active: true });
  const brands = useBrands({ active: true });
  // Which related record is being created on top of this form. `round` remounts
  // the small form so it starts empty; it stays mounted while it fades out.
  const [adding, setAdding] = useState<{
    field: "category" | "brand";
    round: number;
    open: boolean;
  }>({ field: "category", round: 0, open: false });
  const create = useCreateIngredient();
  const update = useUpdateIngredient();
  // Seeded once: the parent mounts this component when the dialog opens and
  // unmounts it on close, so the draft cannot outlive the row it belongs to
  // and no effect is needed to re-seed it.
  const [draft, setDraft] = useState<Draft>(() => (ingredient ? toDraft(ingredient) : EMPTY));

  const mutation = ingredient ? update : create;
  const error = mutation.error;

  const check = useFieldCheck(codesFor(draft), error, PLACES);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit() {
    if (!check.passes()) return;

    const payload = toPayload(draft);
    const done = { onSuccess: () => onClose() };

    if (ingredient) {
      update.mutate({ id: ingredient.id, patch: payload }, done);
    } else {
      create.mutate(payload, done);
    }
  }

  /** The same amounts, said in another unit. */
  function changeEntryUnit(next: EntryUnit) {
    setDraft((current) => {
      const delta = placesOf(current.entry_unit) - placesOf(next);
      return {
        ...current,
        entry_unit: next,
        current_unit_cost: shiftDecimal(current.current_unit_cost, -delta),
        par_qty_base: shiftDecimal(current.par_qty_base, delta),
        min_on_hand_base: shiftDecimal(current.min_on_hand_base, delta),
      };
    });
  }

  function changeBaseUnit(next: BaseUnit) {
    setDraft((current) => ({
      ...current,
      base_unit: next,
      entry_unit: ENTRY_UNITS[next][0] ?? "each",
    }));
  }

  const symbol = UNIT_SYMBOL[draft.entry_unit];
  // The same amount in the other unit of the pair, so a slip of a thousand shows.
  const other = ENTRY_UNITS[draft.base_unit].find((unit) => unit !== draft.entry_unit);
  const delta = other ? placesOf(draft.entry_unit) - placesOf(other) : 0;

  function quantityHint(value: string): string | undefined {
    if (!other || decimal(value, 6) !== null || /^[0.]*$/.test(value.trim())) return undefined;
    return `= ${formatDecimalString(shiftDecimal(value, delta))} ${UNIT_SYMBOL[other]}`;
  }

  function costHint(): string | undefined {
    const value = draft.current_unit_cost;
    if (!other || decimal(value, 6) !== null || /^[0.]*$/.test(value.trim())) return undefined;
    return t("catalog.ingredient.equalsCost", {
      money: formatUnitMoney(shiftDecimal(value, -delta)),
      unit: UNIT_SYMBOL[other],
    });
  }

  function startAdding(field: "category" | "brand") {
    setAdding((current) => ({ field, round: current.round + 1, open: true }));
  }

  function relation(
    field: "category" | "brand",
    kind: GroupKind,
    rows: readonly (Category | Brand)[],
  ) {
    const value = draft[field];
    // A row can point at a record the list does not carry (inactive, or past the
    // first page); keep it selectable so the form does not appear to have none.
    const unlisted = value !== null && !rows.some((row) => String(row.id) === value);

    return (
      <SelectField
        label={t(field === "category" ? "filter.category" : "catalog.brand")}
        value={value ?? ""}
        error={check.errorFor(field)}
        onChange={(event) => set(field, event.currentTarget.value || null)}
        action={
          can(kind.permission) ? (
            <button
              type="button"
              className="iconbtn"
              aria-label={t(kind.keys.create)}
              title={t(kind.keys.create)}
              onClick={() => startAdding(field)}
            >
              <Icon name="plus" />
            </button>
          ) : null
        }
      >
        <option value="">
          {t(field === "category" ? "catalog.noCategory" : "catalog.noBrand")}
        </option>
        {rows.map((row) => (
          <option key={row.id} value={String(row.id)}>
            {row.name}
          </option>
        ))}
        {unlisted ? <option value={value}>#{value}</option> : null}
      </SelectField>
    );
  }

  return (
    <>
      <FormModal
        opened={opened}
        title={ingredient ? t("catalog.ingredient.edit") : t("catalog.ingredient.new")}
        error={error}
        pending={mutation.isPending}
        onSubmit={submit}
        onClose={onClose}
        watch={check.watch}
      >
        <div className="grid-form">
          <TextField
            label={t("catalog.name")}
            required
            maxLength={150}
            capitalize
            name="name"
            value={draft.name}
            error={check.errorFor("name")}
            onChange={(event) => set("name", event.currentTarget.value)}
          />

          {relation("category", CATEGORY, categories.data?.rows ?? [])}
          {relation("brand", BRAND, brands.data?.rows ?? [])}

          <SelectField
            label={t("catalog.ingredient.baseUnit")}
            value={draft.base_unit}
            error={check.errorFor("base_unit")}
            // Not disabled on edit: whether the change is allowed depends on
            // whether movements exist, which only the server knows. It answers
            // with a field error, shown right here.
            hint={ingredient ? t("catalog.ingredient.baseUnitLocked") : undefined}
            onChange={(event) => changeBaseUnit(event.currentTarget.value as BaseUnit)}
          >
            {(Object.keys(UNIT_LABEL_KEY) as BaseUnit[]).map((unit) => (
              <option key={unit} value={unit}>
                {unit === "each" ? UNIT_SYMBOL.each : unit} — {t(UNIT_LABEL_KEY[unit])}
              </option>
            ))}
          </SelectField>

          {ENTRY_UNITS[draft.base_unit].length > 1 ? (
            <SelectField
              label={t("catalog.ingredient.entryUnit")}
              value={draft.entry_unit}
              error={check.errorFor("entry_unit")}
              onChange={(event) => changeEntryUnit(event.currentTarget.value as EntryUnit)}
            >
              {ENTRY_UNITS[draft.base_unit].map((unit) => (
                <option key={unit} value={unit}>
                  {UNIT_SYMBOL[unit]}
                </option>
              ))}
            </SelectField>
          ) : null}
          <TextField
            label={t("catalog.ingredient.unitCost", { unit: symbol })}
            hint={costHint()}
            inputMode="decimal"
            required
            name="current_unit_cost"
            value={draft.current_unit_cost}
            error={check.errorFor("current_unit_cost")}
            onChange={(event) => set("current_unit_cost", event.currentTarget.value)}
          />
          <TextField
            label={t("catalog.ingredient.par", { unit: symbol })}
            hint={quantityHint(draft.par_qty_base)}
            inputMode="decimal"
            required
            name="par_qty_base"
            value={draft.par_qty_base}
            error={check.errorFor("par_qty_base")}
            onChange={(event) => set("par_qty_base", event.currentTarget.value)}
          />
          <TextField
            label={t("catalog.ingredient.min", { unit: symbol })}
            hint={quantityHint(draft.min_on_hand_base)}
            inputMode="decimal"
            required
            name="min_on_hand_base"
            value={draft.min_on_hand_base}
            error={check.errorFor("min_on_hand_base")}
            onChange={(event) => set("min_on_hand_base", event.currentTarget.value)}
          />
          {draft.base_unit === "each" ? null : (
            <TextField
              label={t("catalog.ingredient.density")}
              hint={t("catalog.ingredient.densityHint")}
              inputMode="decimal"
              name="density_g_per_ml"
              value={draft.density_g_per_ml}
              error={check.errorFor("density_g_per_ml")}
              onChange={(event) => set("density_g_per_ml", event.currentTarget.value)}
            />
          )}
        </div>

        <p className="hint">{t("catalog.ingredient.packageHint")}</p>

        <div>
          {draft.base_unit === "each" ? (
            <CheckField
              label={t("catalog.ingredient.catchWeight")}
              checked={draft.catch_weight}
              onChange={(checked) => set("catch_weight", checked)}
            />
          ) : null}
          <CheckField
            label={t("catalog.ingredient.tracked")}
            checked={draft.is_tracked}
            onChange={(checked) => set("is_tracked", checked)}
          />
          <CheckField
            label={t("catalog.ingredient.produced")}
            checked={draft.is_produced}
            onChange={(checked) => set("is_produced", checked)}
          />
          <CheckField
            label={t("catalog.ingredient.active")}
            checked={draft.active}
            onChange={(checked) => set("active", checked)}
          />
        </div>
      </FormModal>

      {/* A sibling, not a child: a form inside a form would submit both. */}
      {adding.round > 0 ? (
        <GroupForm
          key={adding.round}
          kind={adding.field === "category" ? CATEGORY : BRAND}
          opened={adding.open}
          onCreated={(created) => set(adding.field, String(created.id))}
          onClose={() => setAdding((current) => ({ ...current, open: false }))}
        />
      ) : null}
    </>
  );
}
