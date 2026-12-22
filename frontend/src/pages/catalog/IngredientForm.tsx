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

import { Checkbox, Group, Select, Stack, TextInput } from "@mantine/core";
import { useState } from "react";

import { ApiError } from "@/api/errors";
import { useCreateIngredient, useUpdateIngredient, type IngredientInput } from "@/api/mutations";
import { useCategories, type BaseUnit, type Category, type Ingredient } from "@/api/queries";
import { FormModal } from "@/components/FormModal";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";

const UNIT_LABEL_KEY: Record<BaseUnit, MessageKey> = {
  g: "unit.g",
  ml: "unit.ml",
  each: "unit.each",
};

/** The form's own shape: every field a string or a boolean, as typed. */
interface Draft {
  name_es: string;
  name_en: string;
  category: string | null;
  base_unit: BaseUnit;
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
  name_es: "",
  name_en: "",
  category: null,
  base_unit: "g",
  density_g_per_ml: "",
  catch_weight: false,
  current_unit_cost: "0",
  par_qty_base: "0",
  min_on_hand_base: "0",
  is_tracked: true,
  is_produced: false,
  active: true,
};

function toDraft(row: Ingredient): Draft {
  return {
    name_es: row.name_es ?? row.name,
    name_en: row.name_en ?? "",
    category: row.category === null || row.category === undefined ? null : String(row.category),
    base_unit: row.base_unit,
    density_g_per_ml: row.density_g_per_ml ?? "",
    catch_weight: row.catch_weight ?? false,
    current_unit_cost: row.current_unit_cost ?? "0",
    par_qty_base: row.par_qty_base ?? "0",
    min_on_hand_base: row.min_on_hand_base ?? "0",
    is_tracked: row.is_tracked ?? true,
    is_produced: row.is_produced ?? false,
    active: row.active ?? true,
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
    // `name` is the active-language column django-modeltranslation writes
    // through; sending both halves keeps the Spanish original authoritative
    // whichever language the form was filled in.
    name: draft.name_es,
    name_es: draft.name_es,
    name_en: draft.name_en.trim() === "" ? null : draft.name_en,
    category: draft.category === null ? null : Number(draft.category),
    base_unit: draft.base_unit,
    density_g_per_ml: decimalOrNull(draft.density_g_per_ml),
    catch_weight: draft.catch_weight,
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
  ingredient?: Ingredient;
  onClose: () => void;
}

export function IngredientForm({ opened, ingredient, onClose }: IngredientFormProps) {
  const t = useT();
  const categories = useCategories({ active: true });
  const create = useCreateIngredient();
  const update = useUpdateIngredient();
  // Seeded once: the parent mounts this component when the dialog opens and
  // unmounts it on close, so the draft cannot outlive the row it belongs to
  // and no effect is needed to re-seed it.
  const [draft, setDraft] = useState<Draft>(() => (ingredient ? toDraft(ingredient) : EMPTY));

  const mutation = ingredient ? update : create;
  const error = mutation.error;

  function fieldError(field: string): string | undefined {
    return error instanceof ApiError ? (error.fieldError(field) ?? undefined) : undefined;
  }

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit() {
    const payload = toPayload(draft);
    const done = { onSuccess: () => onClose() };

    if (ingredient) {
      update.mutate({ id: ingredient.id, patch: payload }, done);
    } else {
      create.mutate(payload, done);
    }
  }

  const categoryOptions = (categories.data?.rows ?? []).map((row: Category) => ({
    value: String(row.id),
    label: row.name,
  }));

  return (
    <FormModal
      opened={opened}
      title={ingredient ? t("catalog.ingredient.edit") : t("catalog.ingredient.new")}
      error={error}
      pending={mutation.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextInput
        label={t("catalog.ingredient.nameEs")}
        required
        value={draft.name_es}
        error={fieldError("name_es") ?? fieldError("name")}
        onChange={(event) => set("name_es", event.currentTarget.value)}
      />
      <TextInput
        label={t("catalog.ingredient.nameEn")}
        value={draft.name_en}
        error={fieldError("name_en")}
        onChange={(event) => set("name_en", event.currentTarget.value)}
      />

      <Select
        label={t("filter.category")}
        data={categoryOptions}
        value={draft.category}
        clearable
        searchable
        error={fieldError("category")}
        onChange={(value) => set("category", value)}
      />

      <Select
        label={t("catalog.ingredient.baseUnit")}
        data={(Object.keys(UNIT_LABEL_KEY) as BaseUnit[]).map((unit) => ({
          value: unit,
          label: `${unit} — ${t(UNIT_LABEL_KEY[unit])}`,
        }))}
        value={draft.base_unit}
        allowDeselect={false}
        error={fieldError("base_unit")}
        // Not disabled on edit: whether the change is allowed depends on
        // whether movements exist, which only the server knows. It answers
        // with a field error, shown right here.
        description={ingredient ? t("catalog.ingredient.baseUnitLocked") : undefined}
        onChange={(value) => value && set("base_unit", value)}
      />

      <Group grow align="flex-start">
        <TextInput
          label={t("catalog.ingredient.density")}
          description={t("catalog.ingredient.densityHint")}
          inputMode="decimal"
          value={draft.density_g_per_ml}
          error={fieldError("density_g_per_ml")}
          onChange={(event) => set("density_g_per_ml", event.currentTarget.value)}
        />
        <TextInput
          label={t("catalog.ingredient.unitCost")}
          inputMode="decimal"
          value={draft.current_unit_cost}
          error={fieldError("current_unit_cost")}
          onChange={(event) => set("current_unit_cost", event.currentTarget.value)}
        />
      </Group>

      <Group grow align="flex-start">
        <TextInput
          label={t("catalog.ingredient.par")}
          inputMode="decimal"
          value={draft.par_qty_base}
          error={fieldError("par_qty_base")}
          onChange={(event) => set("par_qty_base", event.currentTarget.value)}
        />
        <TextInput
          label={t("catalog.ingredient.min")}
          inputMode="decimal"
          value={draft.min_on_hand_base}
          error={fieldError("min_on_hand_base")}
          onChange={(event) => set("min_on_hand_base", event.currentTarget.value)}
        />
      </Group>

      <Stack gap="var(--space-2)">
        <Checkbox
          label={t("catalog.ingredient.catchWeight")}
          checked={draft.catch_weight}
          onChange={(event) => set("catch_weight", event.currentTarget.checked)}
        />
        <Checkbox
          label={t("catalog.ingredient.tracked")}
          checked={draft.is_tracked}
          onChange={(event) => set("is_tracked", event.currentTarget.checked)}
        />
        <Checkbox
          label={t("catalog.ingredient.produced")}
          checked={draft.is_produced}
          onChange={(event) => set("is_produced", event.currentTarget.checked)}
        />
        <Checkbox
          label={t("catalog.ingredient.active")}
          checked={draft.active}
          onChange={(event) => set("active", event.currentTarget.checked)}
        />
      </Stack>
    </FormModal>
  );
}
