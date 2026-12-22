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

import { Button, Group, Modal, Select, Stack, Table, Text, TextInput } from "@mantine/core";
import { useState } from "react";

import { ApiError } from "@/api/errors";
import {
  useCreatePackage,
  useDeletePackage,
  useUpdatePackage,
  type PackageInput,
} from "@/api/mutations";
import { usePackages, type Ingredient, type PurchasePackage } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { FormModal } from "@/components/FormModal";
import { RowActions } from "@/components/RowActions";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import { formatDecimalString, formatMoney } from "@/lib/format";
import type { components } from "@/api/schema";

type EntryUnit = components["schemas"]["UnitEnum"];
const MANAGE = "catalog.manage_products";

/**
 * Which entry units make sense for an ingredient's dimension, and which one a
 * new package starts on.
 *
 * The default is stated rather than taken from the list's order: the shop buys
 * in kilos and litres, and "the last element" silently meant pounds.
 */
const UNITS_BY_BASE: Record<
  string,
  { readonly units: readonly EntryUnit[]; readonly fallback: EntryUnit }
> = {
  g: { units: ["mg", "g", "kg", "oz", "lb"], fallback: "kg" },
  ml: { units: ["ml", "cl", "l", "fl_oz"], fallback: "l" },
  each: { units: ["each", "dozen"], fallback: "each" },
};

const EACH_ONLY = { units: ["each"] as const, fallback: "each" as const };

interface Draft {
  label: string;
  qty: string;
  unit: EntryUnit;
  last_price: string;
  supplier_name: string;
}

function emptyDraft(baseUnit: string): Draft {
  return {
    label: "",
    qty: "",
    // A package is a sack or a case, not a gram: "25 kg" is one keystroke,
    // "25000 g" is five and a chance to slip a zero.
    unit: (UNITS_BY_BASE[baseUnit] ?? EACH_ONLY).fallback,
    last_price: "",
    supplier_name: "",
  };
}

function PackageForm({
  opened,
  ingredient,
  pkg,
  onClose,
}: {
  opened: boolean;
  ingredient: Ingredient;
  pkg?: PurchasePackage;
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
    label: pkg?.label ?? "",
    last_price: pkg?.last_price ?? "",
    supplier_name: pkg?.supplier_name ?? "",
  }));

  const mutation = pkg ? update : create;

  function fieldError(field: string): string | undefined {
    return mutation.error instanceof ApiError
      ? (mutation.error.fieldError(field) ?? undefined)
      : undefined;
  }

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
      create.mutate(body, done);
    }
  }

  const { units } = UNITS_BY_BASE[ingredient.base_unit] ?? EACH_ONLY;

  return (
    <FormModal
      opened={opened}
      title={pkg ? t("catalog.packages.edit") : t("catalog.packages.new")}
      error={mutation.error}
      pending={mutation.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextInput
        label={t("catalog.packages.label")}
        description={t("catalog.packages.labelHint")}
        required
        value={draft.label}
        error={fieldError("label")}
        onChange={(event) => set("label", event.currentTarget.value)}
      />

      <Group grow align="flex-start">
        <TextInput
          label={t("catalog.packages.qty")}
          inputMode="decimal"
          required={!pkg}
          value={draft.qty}
          error={fieldError("qty") ?? fieldError("qty_in_base")}
          onChange={(event) => set("qty", event.currentTarget.value)}
        />
        <Select
          label={t("catalog.packages.unit")}
          data={units.map((unit) => ({ value: unit, label: unit }))}
          value={draft.unit}
          allowDeselect={false}
          error={fieldError("unit")}
          onChange={(value) => value && set("unit", value)}
        />
      </Group>

      <Group grow align="flex-start">
        <TextInput
          label={t("catalog.packages.price")}
          inputMode="decimal"
          value={draft.last_price}
          error={fieldError("last_price")}
          onChange={(event) => set("last_price", event.currentTarget.value)}
        />
        <TextInput
          label={t("catalog.packages.supplier")}
          value={draft.supplier_name}
          error={fieldError("supplier_name")}
          onChange={(event) => set("supplier_name", event.currentTarget.value)}
        />
      </Group>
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
  const query = usePackages(opened && ingredient ? ingredient.id : undefined);
  const remove = useDeletePackage();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PurchasePackage | undefined>(undefined);
  const [deleting, setDeleting] = useState<PurchasePackage | undefined>(undefined);

  if (!ingredient) return null;

  const rows = query.data?.rows ?? [];

  return (
    <>
      {/* A plain Modal, not FormModal: this half is a list, and a list has
          nothing to submit. The dialogs it opens are the forms. */}
      <Modal
        opened={opened && !formOpen && deleting === undefined}
        onClose={onClose}
        title={t("catalog.packages.title", { name: ingredient.name })}
        centered
        size="lg"
      >
        <Stack gap="var(--space-4)">
          {can(MANAGE) ? (
            <Group justify="flex-end">
              <Button
                size="xs"
                onClick={() => {
                  setEditing(undefined);
                  setFormOpen(true);
                }}
              >
                {t("catalog.packages.new")}
              </Button>
            </Group>
          ) : null}

          {query.isLoading ? <TableSkeleton rows={3} /> : null}
          {query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : null}

          {query.isSuccess && rows.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t("catalog.packages.empty")}
            </Text>
          ) : null}

          {rows.length > 0 ? (
            <Table highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("catalog.packages.label")}</Table.Th>
                  <Table.Th ta="right">{t("catalog.packages.qty")}</Table.Th>
                  <Table.Th ta="right">{t("catalog.packages.price")}</Table.Th>
                  <Table.Th ta="right">{t("catalog.packages.unitCost")}</Table.Th>
                  <Table.Th>
                    <span className="visually-hidden">t("catalog.col.actions")</span>
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((row) => (
                  <Table.Tr key={row.id}>
                    <Table.Td>
                      <Text size="sm">{row.label}</Text>
                      {row.supplier_name ? (
                        <Text size="xs" c="dimmed">
                          {row.supplier_name}
                        </Text>
                      ) : null}
                    </Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">
                        {formatDecimalString(row.qty_in_base)} {ingredient.base_unit}
                      </span>
                    </Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">{formatMoney(row.last_price)}</span>
                    </Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">{formatMoney(row.unit_cost_base)}</span>
                    </Table.Td>
                    <Table.Td>
                      <RowActions
                        permission={MANAGE}
                        name={row.label}
                        onEdit={() => {
                          setEditing(row);
                          setFormOpen(true);
                        }}
                        onDelete={() => setDeleting(row)}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          ) : null}
        </Stack>
      </Modal>

      {/* Mounted only while open: see IngredientsPage. */}
      {formOpen ? (
        <PackageForm
          opened
          ingredient={ingredient}
          pkg={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(undefined);
          }}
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
