/** A new value for one parameter, from a day on. Earlier values stay in its history. */

import { useState } from "react";

import { useAddParameter, useParameterHistory, type Parameter } from "@/api/sales";
import { DateField } from "@/components/DateField";
import { SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { ErrorState } from "@/components/StateMessage";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useI18n } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { today } from "@/lib/lots";
import { shiftDecimal } from "@/lib/units";
import { decimal, maxLength, range, required } from "@/lib/validate";

/** The server's own limits (apps/sales/serializers.py). */
const LIMITS: Record<Parameter["key"], readonly [number, number]> = {
  iva_percent: [0, 100],
  daily_wage: [0.01, 100_000],
  weekly_hours: [1, 168],
  integration_factor: [1, 3],
  burden_percent: [0, 200],
  kwh_price: [0, 1000],
  water_price_m3: [0, 100_000],
  markup_percent: [0, 2000],
  rounding_step: [0.01, 100],
};

export function ParameterForm({
  opened,
  parameter,
  onClose,
}: {
  opened: boolean;
  parameter: Parameter;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const save = useAddParameter();
  const history = useParameterHistory(parameter.key);
  const [draft, setDraft] = useState({
    source: "custom" as "custom" | "default",
    value: shiftDecimal(parameter.custom ?? "", 0),
    from: today(),
    note: "",
  });
  // A blank custom value goes back to the default, when there is one.
  const mayBeBlank = draft.source === "custom" && parameter.default !== null;
  const check = useFieldCheck(
    {
      value:
        (mayBeBlank ? null : required(draft.value)) ??
        decimal(draft.value, 4) ??
        range(draft.value, ...LIMITS[parameter.key]),
      note: maxLength(draft.note, 200),
    },
    save.error,
    { value: 4 },
  );

  function submit() {
    if (!check.passes()) return;
    save.mutate(
      {
        key: parameter.key,
        source: draft.source,
        value: draft.value.trim() || null,
        // Left on today, the server uses its business day, which ends after midnight.
        ...(draft.from === today() ? {} : { effective_from: draft.from }),
        note: draft.note.trim(),
      },
      { onSuccess: () => onClose() },
    );
  }

  return (
    <FormModal
      opened={opened}
      title={t(`cost.param.${parameter.key}`)}
      error={save.error}
      pending={save.isPending}
      onSubmit={submit}
      onClose={onClose}
      watch={check.watch}
    >
      {parameter.note ? <p className="hint">{parameter.note}</p> : null}
      <div className="grid-form">
        <SelectField
          label={t("cost.origin")}
          name="source"
          value={draft.source}
          onChange={(event) => {
            const source = event.currentTarget.value as typeof draft.source;
            setDraft({ ...draft, source, value: shiftDecimal(parameter[source] ?? "", 0) });
          }}
        >
          <option value="custom">{t("cost.custom")}</option>
          <option value="default">{t("cost.default")}</option>
        </SelectField>
        <TextField
          label={t("cost.newValue")}
          hint={mayBeBlank ? t("cost.blankIsDefault") : undefined}
          inputMode="decimal"
          required={!mayBeBlank}
          name="value"
          value={draft.value}
          error={check.errorFor("value")}
          onChange={(event) => setDraft({ ...draft, value: event.currentTarget.value })}
        />
        <DateField
          label={t("cost.from")}
          required
          min={today()}
          value={draft.from}
          error={check.errorFor("effective_from")}
          onChange={(from) => setDraft({ ...draft, from })}
        />
        <TextField
          label={t("inv.note")}
          name="note"
          value={draft.note}
          error={check.errorFor("note")}
          onChange={(event) => setDraft({ ...draft, note: event.currentTarget.value })}
        />
      </div>
      {history.isError ? <ErrorState error={history.error} /> : null}
      <section hidden={!history.data?.rows.length}>
        <h3 className="lbl">{t("cost.history")}</h3>
        <div className="list">
          {(history.data?.rows ?? []).map((row) => (
            <div className="trow" key={row.id}>
              <span>{`${formatDay(row.effective_from ?? "", locale)} · ${t(`cost.${row.source}`)}`}</span>
              <span className="num">
                {row.value ? shiftDecimal(row.value, 0) : t("cost.backToDefault")}
              </span>
            </div>
          ))}
        </div>
      </section>
    </FormModal>
  );
}
