import { useState } from "react";

import { useCreateExpenseType, type ExpenseType } from "@/api/sales";
import { TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { required } from "@/lib/validate";

export function ExpenseTypeForm({
  opened,
  onCreated,
  onClose,
}: {
  opened: boolean;
  onCreated: (created: ExpenseType) => void;
  onClose: () => void;
}) {
  const t = useT();
  const create = useCreateExpenseType();
  const [name, setName] = useState("");
  const check = useFieldCheck({ name: required(name) }, create.error);

  function submit() {
    if (!check.passes()) return;
    create.mutate(name.trim(), {
      onSuccess: (created) => {
        onCreated(created);
        onClose();
      },
    });
  }

  return (
    <FormModal
      opened={opened}
      title={t("cost.newExpenseType")}
      error={create.error}
      pending={create.isPending}
      onSubmit={submit}
      onClose={onClose}
      watch={check.watch}
    >
      <TextField
        label={t("cost.name")}
        capitalize
        required
        maxLength={60}
        name="name"
        value={name}
        error={check.errorFor("name")}
        onChange={(event) => setName(event.currentTarget.value)}
      />
    </FormModal>
  );
}
