/** One count: typed while it is a draft, compared once it is submitted. */

import { useState } from "react";

import {
  useAddMissingLines,
  useApproveCount,
  useDiscardCount,
  useSaveCount,
  useSubmitCount,
  type CountLineInput,
  type StockCount,
} from "@/api/inventory";
import { ApiError } from "@/api/errors";
import { newIdempotencyKey } from "@/api/mutations";
import { useAuth } from "@/auth/context";
import { StatusBadge } from "@/components/StatusBadge";
import { useT } from "@/i18n/context";
import { displayUnit, inDisplayUnit, quantity } from "@/lib/stock";
import { UNIT_SYMBOL, unitsFor } from "@/lib/units";
import { decimal } from "@/lib/validate";

import { ConfirmAction } from "./ConfirmAction";

type Entry = { qty: string; unit: string };
type CountRow = NonNullable<StockCount["lines"]>[number];

function entryOf(line: CountRow): Entry {
  return {
    qty: line.counted_qty_base === null ? "" : inDisplayUnit(line.base_unit, line.counted_qty_base),
    unit: displayUnit(line.base_unit),
  };
}

export function CountSheet({ count, onBack }: { count: StockCount; onBack: () => void }) {
  const t = useT();
  const { can } = useAuth();
  const save = useSaveCount();
  const addMissing = useAddMissingLines();
  const submit = useSubmitCount();
  const approve = useApproveCount();
  const discard = useDiscardCount();
  const lines = count.lines ?? [];
  const [entries, setEntries] = useState<Record<number, Entry>>(() =>
    Object.fromEntries(lines.map((line) => [line.ingredient, entryOf(line)])),
  );
  const [asking, setAsking] = useState<{ what: "approve" | "discard"; key: string }>();

  const draft = count.state === "draft";
  const editable = draft && can("inventory.perform_count");
  const mayDiscard =
    (draft && can("inventory.perform_count")) ||
    (count.state === "submitted" && can("inventory.approve_count"));
  const invalid = (entry: Entry) => entry.qty.trim() !== "" && decimal(entry.qty, 3) !== null;
  const blocked = Object.values(entries).some(invalid);
  const busy = save.isPending || submit.isPending || addMissing.isPending;
  const failure = [save.error, submit.error, addMissing.error].find(
    (error) => error instanceof ApiError,
  );

  const body = (): CountLineInput[] =>
    lines.map((line) => {
      const entry = entries[line.ingredient] ?? entryOf(line);
      return entry.qty.trim() === ""
        ? { ingredient: line.ingredient }
        : {
            ingredient: line.ingredient,
            qty: entry.qty.trim(),
            unit: entry.unit as NonNullable<CountLineInput["unit"]>,
          };
    });

  function set(ingredient: number, patch: Partial<Entry>) {
    save.reset();
    setEntries((current) => ({
      ...current,
      [ingredient]: { ...(current[ingredient] ?? { qty: "", unit: "" }), ...patch },
    }));
  }

  function send() {
    save.mutate({ id: count.id, lines: body() }, { onSuccess: () => submit.mutate(count.id) });
  }

  function stop() {
    setAsking(undefined);
    approve.reset();
    discard.reset();
  }

  return (
    <div className="content-stack">
      <div>
        <button type="button" className="btn" onClick={onBack}>
          {t("inv.ct.back")}
        </button>
      </div>
      <h2>
        {count.name}{" "}
        <StatusBadge tone={count.state === "approved" ? "ok" : "warn"}>
          {t(`inv.ct.state.${count.state}`)}
        </StatusBadge>
      </h2>
      {draft ? <p className="hint">{t("inv.ct.hint")}</p> : null}
      {failure ? (
        <div className="alert err" role="alert">
          {failure.message}
        </div>
      ) : null}

      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t("inv.ingredient")}</th>
              <th className="r">{t("inv.ct.counted")}</th>
              {draft ? null : (
                <>
                  <th className="r">{t("inv.ct.expected")}</th>
                  <th className="r">{t("inv.ct.difference")}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const entry = entries[line.ingredient] ?? entryOf(line);
              const name = line.ingredient_name;
              return (
                <tr key={line.id}>
                  <td data-label={t("inv.ingredient")}>{name}</td>
                  <td data-label={t("inv.ct.counted")} className="r num">
                    {editable ? (
                      <div className="field with-action count-entry">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={t("inv.ct.countedFor", { name })}
                          aria-invalid={invalid(entry)}
                          value={entry.qty}
                          onChange={(event) =>
                            set(line.ingredient, { qty: event.currentTarget.value })
                          }
                        />
                        <select
                          aria-label={t("inv.ct.unitFor", { name })}
                          value={entry.unit}
                          onChange={(event) =>
                            set(line.ingredient, { unit: event.currentTarget.value })
                          }
                        >
                          {unitsFor(line.base_unit).units.map((unit) => (
                            <option key={unit} value={unit}>
                              {UNIT_SYMBOL[unit as keyof typeof UNIT_SYMBOL] ?? unit}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : line.counted_qty_base === null ? (
                      "—"
                    ) : (
                      quantity(line.base_unit, line.counted_qty_base)
                    )}
                  </td>
                  {draft ? null : (
                    <>
                      <td data-label={t("inv.ct.expected")} className="r num">
                        {line.theoretical_qty_base === null
                          ? "—"
                          : quantity(line.base_unit, line.theoretical_qty_base)}
                      </td>
                      <td data-label={t("inv.ct.difference")} className="r num">
                        {line.variance_base === null
                          ? "—"
                          : quantity(line.base_unit, line.variance_base)}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="acts" role="group">
        {editable ? (
          <>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => addMissing.mutate(count.id)}
            >
              {t("inv.ct.addMissing")}
            </button>
            <button
              type="button"
              className="btn"
              disabled={blocked || busy}
              onClick={() => save.mutate({ id: count.id, lines: body() })}
            >
              {t("inv.ct.save")}
            </button>
            <button type="button" className="btn primary" disabled={blocked || busy} onClick={send}>
              {t("inv.ct.submit")}
            </button>
          </>
        ) : null}
        {count.state === "submitted" && can("inventory.approve_count") ? (
          <button
            type="button"
            className="btn primary"
            onClick={() => setAsking({ what: "approve", key: newIdempotencyKey() })}
          >
            {t("inv.ct.approve")}
          </button>
        ) : null}
        {mayDiscard ? (
          <button
            type="button"
            className="btn"
            onClick={() => setAsking({ what: "discard", key: newIdempotencyKey() })}
          >
            {t("inv.ct.discard")}
          </button>
        ) : null}
      </div>
      <p className="hint" aria-live="polite">
        {save.isSuccess && draft ? t("inv.ct.saved") : ""}
      </p>

      {asking?.what === "approve" ? (
        <ConfirmAction
          open
          title={t("inv.ct.approve")}
          message={t("inv.ct.approveAsk")}
          error={approve.error}
          pending={approve.isPending}
          onConfirm={() => approve.mutate({ id: count.id, key: asking.key }, { onSuccess: stop })}
          onClose={stop}
        />
      ) : null}
      {asking?.what === "discard" ? (
        <ConfirmAction
          open
          title={t("inv.ct.discard")}
          message={t("inv.ct.discardAsk")}
          error={discard.error}
          pending={discard.isPending}
          onConfirm={() => discard.mutate(count.id, { onSuccess: onBack })}
          onClose={stop}
        />
      ) : null}
    </div>
  );
}
