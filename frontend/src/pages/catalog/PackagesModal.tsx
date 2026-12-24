/**
 * The purchase packages of one ingredient: "Costal 25 kg", "Caja 12 pzas".
 *
 * A modal over a row rather than a screen of its own. A package only means
 * anything next to its ingredient, and a separate page would make the common
 * job -- "this sack costs 700 now" -- a navigation exercise.
 *
 * The size is typed in a human unit and converted once, on the server
 * (ADR-0002). This form therefore sends `qty` + `unit` and never
 * `qty_in_base`: the contract accepts one or the other, and computing grams in
 * the browser would put a second conversion in a second language.
 */

import { useState } from "react";

import {
  useCreatePackage,
  useDeletePackage,
  useUpdatePackage,
  type PackageInput,
} from "@/api/mutations";
import { usePackages, type Ingredient, type PurchasePackage } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { SelectField, TextField } from "@/components/Field";
import { FormModal } from "@/components/FormModal";
import { RowActions } from "@/components/RowActions";
import { SmokeDialog } from "@/components/SmokeDialog";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useDialog } from "@/components/useDialog";
import { useFieldCheck } from "@/components/useFieldCheck";
import { useT } from "@/i18n/context";
import { formatDecimalString, formatMoney, formatUnitMoney } from "@/lib/format";
import { capitalizeFirst } from "@/lib/text";
import { ENTRY_UNITS, placesOf, shiftDecimal, UNIT_SYMBOL, unitsFor } from "@/lib/units";
import { decimal, maxWhole, range, required } from "@/lib/validate";
import type { components } from "@/api/schema";

type EntryUnit = components["schemas"]["UnitEnum"];
const MANAGE = "catalog.manage_products";

interface Draft {
  label: string;
  qty: string;
  unit: EntryUnit;
  last_price: string;
  supplier_name: string;
}

/** The server's columns: four places for the typed size and for the price. */
const PLACES = { qty: 4, last_price: 4 } as const;
const MIN_QTY = 0.0001;
const MAX_QTY = 9_999_999_999.9999;

function emptyDraft(baseUnit: string): Draft {
  return {
    label: "",
    qty: "",
    // A package is a sack or a case, not a gram: "25 kg" is one keystroke,
    // "25000 g" is five and a chance to slip a zero.
    unit: unitsFor(baseUnit).fallback,
    last_price: "",
    supplier_name: "",
  };
}

export function PackageForm({
  opened,
  ingredient,
  pkg,
  onCreated,
  onClose,
}: {
  opened: boolean;
  ingredient: Ingredient;
  pkg?: PurchasePackage | undefined;
  onCreated?: (row: PurchasePackage) => void;
  onClose: () => void;
}) {
  const t = useT();
  const create = useCreatePackage();
  const update = useUpdatePackage();
  // Seeded once; the parent mounts this form when its dialog opens.
  //
  // `qty` starts blank even when editing: the stored size is in base units,
  // and pre-filling "25000" next to a unit picker invites somebody to read it
  // as kilos. Left empty, the size is simply unchanged.
  const [draft, setDraft] = useState<Draft>(() => ({
    ...emptyDraft(ingredient.base_unit),
    label: capitalizeFirst(pkg?.label ?? ""),
    last_price: pkg?.last_price ?? "",
    supplier_name: capitalizeFirst(pkg?.supplier_name ?? ""),
  }));

  const mutation = pkg ? update : create;

  const check = useFieldCheck(
    {
      label: required(draft.label),
      // Required only for a new package: blank on an edit means "unchanged".
      qty:
        (pkg ? null : required(draft.qty)) ??
        decimal(draft.qty, PLACES.qty) ??
        range(draft.qty || "1", MIN_QTY, MAX_QTY),
      last_price: decimal(draft.last_price, PLACES.last_price) ?? maxWhole(draft.last_price, 10),
    },
    mutation.error,
    PLACES,
  );

  /**
   * The value is read here, not inside the updater.
   *
   * React nulls `currentTarget` once the handler returns, and a functional
   * `setState` runs later -- so reading it in there throws "cannot read
   * properties of null" the moment anybody types.
   */
  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit() {
    if (!check.passes()) return;

    const sizeGiven = draft.qty.trim() !== "";
    const body = {
      ingredient: ingredient.id,
      label: draft.label,
      last_price: draft.last_price.trim() === "" ? null : draft.last_price.trim(),
      supplier_name: draft.supplier_name,
      ...(sizeGiven ? { qty: draft.qty.trim(), unit: draft.unit } : {}),
    } as PackageInput;
    const done = { onSuccess: () => onClose() };

    if (pkg) {
      update.mutate({ id: pkg.id, patch: body }, done);
    } else {
      create.mutate(body, {
        onSuccess: (row) => {
          onCreated?.(row);
          onClose();
        },
      });
    }
  }

  const { units } = unitsFor(ingredient.base_unit);

  return (
    <FormModal
      opened={opened}
      title={pkg ? t("catalog.packages.edit") : t("catalog.packages.new")}
      error={mutation.error}
      pending={mutation.isPending}
      onSubmit={submit}
      onClose={onClose}
      watch={check.watch}
    >
      <div className="grid-form">
        <TextField
          label={t("catalog.packages.label")}
          hint={t("catalog.packages.labelHint")}
          required
          maxLength={120}
          capitalize
          name="label"
          value={draft.label}
          error={check.errorFor("label")}
          onChange={(event) => set("label", event.currentTarget.value)}
        />
        <TextField
          label={t("catalog.packages.qty")}
          inputMode="decimal"
          required={!pkg}
          name="qty"
          value={draft.qty}
          error={check.errorFor("qty", "qty_in_base")}
          onChange={(event) => set("qty", event.currentTarget.value)}
        />
        <SelectField
          label={t("catalog.packages.unit")}
          value={draft.unit}
          error={check.errorFor("unit")}
          onChange={(event) => set("unit", event.currentTarget.value as EntryUnit)}
        >
          {units.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </SelectField>
        <TextField
          label={t("catalog.packages.price")}
          inputMode="decimal"
          name="last_price"
          value={draft.last_price}
          error={check.errorFor("last_price")}
          onChange={(event) => set("last_price", event.currentTarget.value)}
        />
        <TextField
          label={t("catalog.packages.supplier")}
          maxLength={120}
          capitalize
          value={draft.supplier_name}
          error={check.errorFor("supplier_name")}
          onChange={(event) => set("supplier_name", event.currentTarget.value)}
        />
      </div>
    </FormModal>
  );
}

export interface PackagesModalProps {
  opened: boolean;
  ingredient?: Ingredient;
  onClose: () => void;
}

export function PackagesModal({ opened, ingredient, onClose }: PackagesModalProps) {
  const t = useT();
  const { can } = useAuth();
  const query = usePackages(ingredient?.id);
  const remove = useDeletePackage();

  const form = useDialog<PurchasePackage>();
  const [deleting, setDeleting] = useState<PurchasePackage | undefined>(undefined);

  if (!ingredient) return null;

  const rows = query.data?.rows ?? [];
  const priceUnit = ENTRY_UNITS[ingredient.base_unit][0] ?? "each";

  return (
    <>
      {/* Not a FormModal: this half is a list, and a list has nothing to
          submit. The dialogs it opens are the forms. */}
      <SmokeDialog
        open={opened && !form.open && deleting === undefined}
        onClose={onClose}
        title={t("catalog.packages.title", { name: ingredient.name })}
        wide
      >
        {can(MANAGE) ? (
          <div>
            <button type="button" className="btn primary" onClick={() => form.show()}>
              {t("catalog.packages.new")}
            </button>
          </div>
        ) : null}

        {query.isLoading ? <TableSkeleton rows={3} /> : null}
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}

        {query.isSuccess && rows.length === 0 ? (
          <p className="hint">{t("catalog.packages.empty")}</p>
        ) : null}

        {rows.length > 0 ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("catalog.packages.label")}</th>
                  <th className="r">{t("catalog.packages.qty")}</th>
                  <th className="r">{t("catalog.packages.price")}</th>
                  <th className="r">{t("catalog.packages.unitCost")}</th>
                  <th>
                    <span className="sr">{t("catalog.col.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("catalog.packages.label")}>
                      <div>
                        {row.label}
                        {row.supplier_name ? (
                          <span className="cell-sub">{row.supplier_name}</span>
                        ) : null}
                      </div>
                    </td>
                    <td data-label={t("catalog.packages.qty")} className="r num">
                      {formatDecimalString(row.qty_in_base)} {ingredient.base_unit}
                    </td>
                    <td data-label={t("catalog.packages.price")} className="r num">
                      {formatMoney(row.last_price)}
                    </td>
                    <td data-label={t("catalog.packages.unitCost")} className="r num">
                      {row.unit_cost_base
                        ? `${formatUnitMoney(shiftDecimal(row.unit_cost_base, placesOf(priceUnit)))} / ${UNIT_SYMBOL[priceUnit]}`
                        : "—"}
                    </td>
                    <td className="noLabel">
                      <RowActions
                        permission={MANAGE}
                        name={row.label}
                        onEdit={() => form.show(row)}
                        onDelete={() => setDeleting(row)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </SmokeDialog>

      {form.round > 0 ? (
        <PackageForm
          key={form.round}
          opened={form.open}
          ingredient={ingredient}
          pkg={form.value}
          onClose={form.hide}
        />
      ) : null}

      <ConfirmDelete
        opened={deleting !== undefined}
        name={deleting?.label ?? ""}
        error={remove.error}
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) });
        }}
        onClose={() => {
          setDeleting(undefined);
          remove.reset();
        }}
      />
    </>
  );
}
