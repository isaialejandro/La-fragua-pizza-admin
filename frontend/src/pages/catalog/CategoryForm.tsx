/**
 * Create or edit a category.
 *
 * Four fields, the same create/edit pairing as the ingredient form, and the
 * same rule about where errors come from: the server's field errors are shown
 * against the field, and nothing is validated twice in the browser.
 *
 * The slug is suggested from the Spanish name while creating, and left alone
 * once it exists -- it appears in links and reports, so changing it silently
 * because somebody fixed a typo in the name would break them.
 */

import { Checkbox, Group, TextInput } from "@mantine/core";
import { useState } from "react";

import { ApiError } from "@/api/errors";
import { useCreateCategory, useUpdateCategory, type CategoryInput } from "@/api/mutations";
import type { Category } from "@/api/queries";
import { FormModal } from "@/components/FormModal";
import { useT } from "@/i18n/context";
import { slugify } from "@/lib/slug";

interface Draft {
  name_es: string;
  name_en: string;
  slug: string;
  sort_order: string;
  active: boolean;
}

const EMPTY: Draft = { name_es: "", name_en: "", slug: "", sort_order: "100", active: true };

function toDraft(category?: Category): Draft {
  if (!category) return EMPTY;

  return {
    name_es: category.name_es ?? category.name,
    name_en: category.name_en ?? "",
    slug: category.slug,
    sort_order: String(category.sort_order ?? 100),
    active: category.active ?? true,
  };
}

export interface CategoryFormProps {
  opened: boolean;
  category?: Category;
  onClose: () => void;
}

export function CategoryForm({ opened, category, onClose }: CategoryFormProps) {
  const t = useT();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  // Seeded once, because the parent mounts this component when the dialog
  // opens and unmounts it when it closes. No effect, and no stale draft from
  // the row that was open last time.
  const [draft, setDraft] = useState<Draft>(() => toDraft(category));
  const [slugTouched, setSlugTouched] = useState(Boolean(category));

  const mutation = category ? update : create;

  function fieldError(field: string): string | undefined {
    return mutation.error instanceof ApiError
      ? (mutation.error.fieldError(field) ?? undefined)
      : undefined;
  }

  /** Read the value in the handler: `currentTarget` is null by the time a
   * functional setState runs. */
  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function onNameChange(value: string) {
    setDraft((current) => ({
      ...current,
      name_es: value,
      slug: slugTouched ? current.slug : slugify(value),
    }));
  }

  function submit() {
    const payload = {
      name: draft.name_es,
      name_es: draft.name_es,
      name_en: draft.name_en.trim() === "" ? null : draft.name_en,
      slug: draft.slug,
      sort_order: Number(draft.sort_order),
      active: draft.active,
    } as CategoryInput;
    const done = { onSuccess: () => onClose() };

    if (category) {
      update.mutate({ id: category.id, patch: payload }, done);
    } else {
      create.mutate(payload, done);
    }
  }

  return (
    <FormModal
      opened={opened}
      title={category ? t("catalog.categories.edit") : t("catalog.categories.new")}
      error={mutation.error}
      pending={mutation.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextInput
        label={t("catalog.ingredient.nameEs")}
        required
        value={draft.name_es}
        error={fieldError("name_es") ?? fieldError("name")}
        onChange={(event) => onNameChange(event.currentTarget.value)}
      />
      <TextInput
        label={t("catalog.ingredient.nameEn")}
        value={draft.name_en}
        error={fieldError("name_en")}
        onChange={(event) => set("name_en", event.currentTarget.value)}
      />
      <Group grow align="flex-start">
        <TextInput
          label={t("catalog.categories.slug")}
          description={t("catalog.categories.slugHint")}
          required
          value={draft.slug}
          error={fieldError("slug")}
          onChange={(event) => {
            setSlugTouched(true);
            set("slug", event.currentTarget.value);
          }}
        />
        <TextInput
          label={t("catalog.categories.sortOrder")}
          inputMode="numeric"
          value={draft.sort_order}
          error={fieldError("sort_order")}
          onChange={(event) => set("sort_order", event.currentTarget.value)}
        />
      </Group>
      <Checkbox
        label={t("catalog.ingredient.active")}
        checked={draft.active}
        onChange={(event) => set("active", event.currentTarget.checked)}
      />
    </FormModal>
  );
}
