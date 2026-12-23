/**
 * Create or edit a category or a brand.
 *
 * The browser mirrors the server's format rules (ADR-0011), and the server's
 * field errors are shown against the field.
 *
 * The slug is suggested from the name while creating, and left alone once it
 * exists -- it appears in links and reports, so changing it silently because
 * somebody fixed a typo in the name would break them.
 */

import { useState } from "react";

import type { CategoryInput } from "@/api/mutations";
import type { Brand, Category } from "@/api/queries";
import { CheckField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { capitalizeFirst } from "@/lib/text";
import { slugify } from "@/lib/slug";
import { integer, range, required, slug } from "@/lib/validate";
import type { GroupKind } from "./groupKinds";

interface Draft {
  name: string;
  slug: string;
  sort_order: string;
  active: boolean;
}

/** The server's PositiveSmallIntegerField. */
const MAX_SORT_ORDER = 32767;

const EMPTY: Draft = { name: "", slug: "", sort_order: "100", active: true };

function toDraft(row?: Category | Brand): Draft {
  if (!row) return EMPTY;

  return {
    name: capitalizeFirst(row.name),
    slug: row.slug,
    sort_order: String(row.sort_order ?? 100),
    active: row.active ?? true,
  };
}

export interface GroupFormProps {
  opened: boolean;
  kind: GroupKind;
  row?: Category | Brand | undefined;
  /** Told about a newly created row, so a parent form can select it. */
  onCreated?: ((created: Category | Brand) => void) | undefined;
  onClose: () => void;
}

export function GroupForm({ opened, kind, row, onCreated, onClose }: GroupFormProps) {
  const t = useT();
  const create = kind.useCreate();
  const update = kind.useUpdate();
  // Seeded once, because the parent mounts this component when the dialog
  // opens. No effect, and no stale draft from the row that was open last time.
  const [draft, setDraft] = useState<Draft>(() => toDraft(row));
  const [slugTouched, setSlugTouched] = useState(Boolean(row));

  const mutation = row ? update : create;

  const check = useFieldCheck(
    {
      name: required(draft.name),
      slug: required(draft.slug) ?? slug(draft.slug),
      sort_order:
        required(draft.sort_order) ??
        integer(draft.sort_order) ??
        range(draft.sort_order, 0, MAX_SORT_ORDER),
    },
    mutation.error,
  );

  /** Read the value in the handler: `currentTarget` is null by the time a
   * functional setState runs. */
  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function onNameChange(value: string) {
    setDraft((current) => ({
      ...current,
      name: value,
      slug: slugTouched ? current.slug : slugify(value),
    }));
  }

  function submit() {
    if (!check.passes()) return;

    const payload = {
      name: draft.name,
      slug: draft.slug,
      sort_order: Number(draft.sort_order),
      active: draft.active,
    } as CategoryInput;

    if (row) {
      update.mutate({ id: row.id, patch: payload }, { onSuccess: () => onClose() });
    } else {
      create.mutate(payload, {
        onSuccess: (created) => {
          onCreated?.(created);
          onClose();
        },
      });
    }
  }

  return (
    <FormModal
      opened={opened}
      title={t(row ? kind.keys.edit : kind.keys.create)}
      error={mutation.error}
      pending={mutation.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="grid-form">
        <TextField
          label={t("catalog.name")}
          required
          maxLength={100}
          capitalize
          value={draft.name}
          error={check.errorFor("name")}
          onChange={(event) => onNameChange(event.currentTarget.value)}
        />
        <TextField
          label={t("catalog.categories.slug")}
          hint={t("catalog.categories.slugHint")}
          required
          maxLength={120}
          value={draft.slug}
          error={check.errorFor("slug")}
          onChange={(event) => {
            setSlugTouched(true);
            set("slug", event.currentTarget.value);
          }}
        />
        <TextField
          label={t("catalog.categories.sortOrder")}
          inputMode="numeric"
          required
          value={draft.sort_order}
          error={check.errorFor("sort_order")}
          onChange={(event) => set("sort_order", event.currentTarget.value)}
        />
      </div>
      <CheckField
        label={t("catalog.ingredient.active")}
        checked={draft.active}
        onChange={(checked) => set("active", checked)}
      />
    </FormModal>
  );
}
