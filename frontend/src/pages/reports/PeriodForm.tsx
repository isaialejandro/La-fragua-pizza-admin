/** The report's period: two calendar dates, the start not after the end. */

import { useState } from "react";

import { DateField } from "@/components/DateField";
import { FormModal } from "@/components/FormModal";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { date, dateOrder, required } from "@/lib/validate";

export interface Period {
  from: string;
  to: string;
}

export function PeriodForm({
  opened,
  period,
  onApply,
  onClose,
}: {
  opened: boolean;
  period: Period;
  onApply: (period: Period) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(period);
  const check = useFieldCheck(
    {
      from: required(draft.from) ?? date(draft.from),
      to: required(draft.to) ?? date(draft.to) ?? dateOrder(draft.from, draft.to),
    },
    null,
  );

  function set(key: keyof Period, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
    check.touch(key);
  }

  return (
    <FormModal
      opened={opened}
      title={t("reports.periodTitle")}
      submitLabel={t("reports.apply")}
      onSubmit={() => {
        if (!check.passes()) return;
        onApply(draft);
        onClose();
      }}
      onClose={onClose}
    >
      <div className="grid-form">
        <DateField
          label={t("reports.from")}
          required
          value={draft.from}
          error={check.errorFor("from")}
          onChange={(value) => set("from", value)}
        />
        <DateField
          label={t("reports.to")}
          required
          value={draft.to}
          error={check.errorFor("to")}
          onChange={(value) => set("to", value)}
        />
      </div>
    </FormModal>
  );
}
