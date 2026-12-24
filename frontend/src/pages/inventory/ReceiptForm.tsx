/** A supplier's bill, typed as printed: the server checks it adds up. */

import { useState } from "react";

import { useCreateReceipt, type ReceiptInput } from "@/api/inventory";
import { ApiError } from "@/api/errors";
import { useIngredientsById, type Ingredient } from "@/api/queries";
import { DateField } from "@/components/DateField";
import { TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { formatMoney } from "@/lib/format";
import { today, occurredAt } from "@/lib/lots";
import { fromCents, sumCents, toCents } from "@/lib/money";
import { date, notFuture, maxLength, money, required, type ErrorCode } from "@/lib/validate";

import { lineCodes, lineInput, type Line } from "./receiptLine";
import { IngredientForm } from "@/pages/catalog/IngredientForm";
import { PackageForm } from "@/pages/catalog/PackagesModal";

import { ReceiptLineFields } from "./ReceiptLineFields";

const MAX_TOTAL = 10_000_000;

const blank = (key: number): Line => ({
  key,
  ingredient: "",
  package: "",
  count: "1",
  qty: "",
  unit: "",
  amount: "",
  expires_on: "",
  damaged: false,
  damaged_qty: "",
  damaged_unit: "",
  damaged_reason: "quality",
  damaged_note: "",
});

/** The server's errors for the lines come nested; a person needs the sentences. */
function sentences(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(sentences) : [];
}

export function ReceiptForm({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useT();
  const create = useCreateReceipt();
  const [head, setHead] = useState({
    supplier: "",
    folio: "",
    date: today(),
    tax: "",
    total: "",
  });
  const [lines, setLines] = useState<readonly Line[]>(() => [blank(0)]);

  // Which record is being created for which line. `round` gives each one an empty form.
  const [adding, setAdding] = useState<{
    kind: "ingredient" | "package";
    line: number;
    round: number;
    open: boolean;
  }>({ kind: "ingredient", line: 0, round: 0, open: false });

  const chosen = useIngredientsById([
    ...new Set(lines.flatMap((line) => (line.ingredient ? [Number(line.ingredient)] : []))),
  ]);
  const find = (line: Line): Ingredient | undefined =>
    chosen.find((row) => String(row.id) === line.ingredient);

  const codes: Record<string, ErrorCode | null> = {
    supplier_name: required(head.supplier) ?? maxLength(head.supplier, 120),
    folio: maxLength(head.folio, 60),
    occurred_at: required(head.date) ?? date(head.date) ?? notFuture(head.date, today()),
    tax_total: head.tax.trim() ? money(head.tax, MAX_TOTAL) : null,
    total: required(head.total) ?? money(head.total, MAX_TOTAL),
    ...Object.fromEntries(
      lines.flatMap((line) => Object.entries(lineCodes(line, find(line), head.date))),
    ),
  };
  const check = useFieldCheck(codes, create.error, { total: 2, tax_total: 2 });

  // Only amounts that are already valid money are added up.
  const typed = [head.tax, ...lines.map((line) => line.amount)].filter((value) => value.trim());
  const sum =
    typed.length > 0 && typed.every((value) => money(value, MAX_TOTAL) === null)
      ? fromCents(sumCents(typed.map(toCents)))
      : null;
  const lineErrors = create.error instanceof ApiError ? sentences(create.error.details?.lines) : [];

  // The server's own rule, a cent of rounding allowed, said in the reader's language.
  const mismatch =
    sum !== null &&
    money(head.total, MAX_TOTAL) === null &&
    head.total.trim() !== "" &&
    Math.abs(toCents(head.total) - toCents(sum)) > 1
      ? t("inv.rc.mismatch", { sum: formatMoney(sum) })
      : undefined;

  function set(key: keyof typeof head, value: string) {
    setHead((current) => ({ ...current, [key]: value }));
  }

  function change(key: number, patch: Partial<Line>) {
    setLines((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function submit() {
    // A line's units and rules come from its record, so wait for every one of them.
    if (!check.passes() || mismatch || lines.some((line) => !find(line))) return;
    const body: ReceiptInput = {
      supplier_name: head.supplier.trim(),
      folio: head.folio.trim(),
      total: head.total.trim(),
      tax_total: head.tax.trim() || "0",
      ...occurredAt(head.date),
      lines: lines.map((line) => lineInput(line, find(line))),
    };
    create.mutate(body, { onSuccess: () => onClose() });
  }

  function add(kind: "ingredient" | "package", line: number) {
    setAdding((current) => ({ kind, line, round: current.round + 1, open: true }));
  }

  const closeAdding = () => setAdding((current) => ({ ...current, open: false }));
  const addingTo = lines.find((line) => line.key === adding.line);
  const packageFor = addingTo ? find(addingTo) : undefined;

  return (
    <>
      <FormModal
        opened={opened}
        title={t("inv.rc.new")}
        error={create.error}
        pending={create.isPending}
        onSubmit={submit}
        onClose={onClose}
        watch={check.watch}
      >
        <div className="grid-form">
          <TextField
            label={t("inv.rc.supplier")}
            required
            capitalize
            name="supplier_name"
            value={head.supplier}
            error={check.errorFor("supplier_name")}
            onChange={(event) => set("supplier", event.currentTarget.value)}
          />
          <TextField
            label={t("inv.rc.folio")}
            name="folio"
            value={head.folio}
            error={check.errorFor("folio")}
            onChange={(event) => set("folio", event.currentTarget.value)}
          />
          <DateField
            label={t("inv.date")}
            required
            max={today()}
            value={head.date}
            error={check.errorFor("occurred_at")}
            onChange={(value) => {
              set("date", value);
              check.touch("occurred_at");
            }}
          />
        </div>

        {lines.map((line, index) => (
          <ReceiptLineFields
            onAdd={(kind) => add(kind, line.key)}
            key={line.key}
            line={line}
            number={index + 1}
            ingredient={find(line)}
            received={head.date}
            check={check}
            onChange={(patch) => change(line.key, patch)}
            onRemove={
              lines.length > 1
                ? () => setLines((current) => current.filter((row) => row.key !== line.key))
                : undefined
            }
          />
        ))}

        {lineErrors.length > 0 || check.errorFor("lines") ? (
          <div className="alert err" role="alert">
            {lineErrors.join(" ") || check.errorFor("lines")}
          </div>
        ) : null}

        <div>
          <button
            type="button"
            className="btn"
            onClick={() =>
              setLines((current) => [...current, blank((current.at(-1)?.key ?? 0) + 1)])
            }
          >
            {t("inv.rc.addLine")}
          </button>
        </div>

        <div className="grid-form">
          <TextField
            label={t("inv.rc.tax")}
            inputMode="decimal"
            name="tax_total"
            value={head.tax}
            error={check.errorFor("tax_total")}
            onChange={(event) => set("tax", event.currentTarget.value)}
          />
          <TextField
            label={t("inv.rc.total")}
            inputMode="decimal"
            required
            name="total"
            value={head.total}
            error={check.errorFor("total") ?? mismatch}
            hint={sum === null ? undefined : t("inv.rc.sum", { sum: formatMoney(sum) })}
            onChange={(event) => set("total", event.currentTarget.value)}
          />
        </div>
      </FormModal>

      {/* Siblings, not children: a form inside a form would submit both. */}
      {adding.round > 0 && adding.kind === "ingredient" ? (
        <IngredientForm
          key={adding.round}
          opened={adding.open}
          onCreated={(row) =>
            change(adding.line, { ingredient: String(row.id), package: "", unit: "" })
          }
          onClose={closeAdding}
        />
      ) : null}
      {adding.round > 0 && adding.kind === "package" && packageFor ? (
        <PackageForm
          key={adding.round}
          opened={adding.open}
          ingredient={packageFor}
          onCreated={(row) => change(adding.line, { package: String(row.id) })}
          onClose={closeAdding}
        />
      ) : null}
    </>
  );
}
