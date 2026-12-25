/** A size or an extra: what it adds to the price and to the cost. */

import { useState } from "react";

import { CATEGORIES, useSaveMenuOption, type MenuCategory, type MenuOption } from "@/api/sales";
import { CheckField, SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { shiftDecimal } from "@/lib/units";
import { decimal, range, required } from "@/lib/validate";

export function OptionForm({
  opened,
  option,
  onClose,
}: {
  opened: boolean;
  option?: MenuOption | undefined;
  onClose: () => void;
}) {
  const t = useT();
  const save = useSaveMenuOption();
  const [draft, setDraft] = useState({
    category: option?.category ?? "pizza",
    kind: option?.kind ?? "extra",
    name: option?.name ?? "",
    price: option?.price ?? "",
    cost: shiftDecimal(option?.cost ?? "", 0),
    active: option?.active ?? true,
  });
  const amount = (value: string, places: number) =>
    required(value) ?? decimal(value, places) ?? range(value, 0, 10_000);
  const check = useFieldCheck(
    { name: required(draft.name), price: amount(draft.price, 2), cost: amount(draft.cost, 4) },
    save.error,
    { price: 2, cost: 4 },
  );

  function submit() {
    if (!check.passes()) return;
    const body = {
      ...draft,
      name: draft.name.trim(),
      price: draft.price.trim(),
      cost: draft.cost.trim(),
    };
    save.mutate({ id: option?.id, body }, { onSuccess: () => onClose() });
  }

  return (
    <FormModal
      opened={opened}
      title={option ? option.name : t("cost.newOption")}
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
          maxLength={60}
          name="name"
          value={draft.name}
          error={check.errorFor("name")}
          onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
        />
        <SelectField
          label={t("cost.optionKind")}
          name="kind"
          value={draft.kind}
          onChange={(event) =>
            setDraft({ ...draft, kind: event.currentTarget.value as MenuOption["kind"] })
          }
        >
          <option value="size">{t("pos.size")}</option>
          <option value="extra">{t("cost.extra")}</option>
        </SelectField>
        <SelectField
          label={t("cost.category")}
          name="category"
          value={draft.category}
          onChange={(event) =>
            setDraft({ ...draft, category: event.currentTarget.value as MenuCategory })
          }
        >
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t(`pos.category.${category}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          label={t("cost.addsPrice")}
          inputMode="decimal"
          required
          name="price"
          value={draft.price}
          error={check.errorFor("price")}
          onChange={(event) => setDraft({ ...draft, price: event.currentTarget.value })}
        />
        <TextField
          label={t("cost.addsCost")}
          inputMode="decimal"
          required
          name="cost"
          value={draft.cost}
          error={check.errorFor("cost")}
          onChange={(event) => setDraft({ ...draft, cost: event.currentTarget.value })}
        />
      </div>
      <CheckField
        label={t("cost.active")}
        checked={draft.active}
        onChange={(active) => setDraft({ ...draft, active })}
      />
    </FormModal>
  );
}
