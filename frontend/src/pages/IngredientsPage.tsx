/**
 * Ingredients.
 *
 * The container half of the container/presentational split: it owns the
 * query, the list controls and the dialogs, and hands rows to a pure table.
 *
 * Three decisions worth naming:
 *
 * - Quantities are rendered as the strings the API sent. They are Decimals on
 *   the server and `string` in the contract, and parsing them to a JS number
 *   would reintroduce exactly the float error the backend took care to avoid.
 *   Formatting lives in `lib/format.ts` and never calls Number().
 * - Every list control -- page, search, category, status, ordering -- lives in
 *   the URL, so a view is shareable and survives a reload.
 * - Write buttons are drawn only for `catalog.manage_products`. The server
 *   refuses the write either way; this decides what is on screen (ADR-0007).
 */

import { Badge, Button, Group, Pagination, Select, Stack, Table, Text, Title } from "@mantine/core";
import { useState } from "react";

import { useDeleteIngredient } from "@/api/mutations";
import {
  useCategories,
  useIngredients,
  type BaseUnit,
  type Ingredient,
  type IngredientListParams,
} from "@/api/queries";
import { useAuth } from "@/auth/context";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { RowActions } from "@/components/RowActions";
import { SearchInput } from "@/components/SearchInput";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDecimalString, formatMoney } from "@/lib/format";
import { IngredientForm } from "./catalog/IngredientForm";
import { PackagesModal } from "./catalog/PackagesModal";
import { SortableHeader } from "./catalog/SortableHeader";

const MANAGE = "catalog.manage_products";

/** How the three base units read to a human, in whichever language is on. */
const UNIT_LABEL_KEY: Record<BaseUnit, MessageKey> = {
  g: "unit.g",
  ml: "unit.ml",
  each: "unit.each",
};

/** Everything the URL carries about this list. */
export interface IngredientsView {
  page: number;
  search: string;
  category: string;
  status: string;
  ordering: string;
}

type IngredientRowsProps = {
  rows: readonly Ingredient[];
  /**
   * Category id -> name. A lookup rather than rewritten rows: the row must
   * keep its real `category` id, because that is what the edit form posts
   * back. Replacing the id with the name in the row is how an edit ends up
   * sending "Lacteos" where the server expects 3.
   */
  categoryName?: ReadonlyMap<string, string>;
  onEdit?: (row: Ingredient) => void;
  onDelete?: (row: Ingredient) => void;
  onPackages?: (row: Ingredient) => void;
};

/** Presentational: no fetching, no page state. Translation only. */
export function IngredientRows({
  rows,
  categoryName,
  onEdit,
  onDelete,
  onPackages,
}: IngredientRowsProps) {
  const t = useT();

  return (
    <Table.Tbody>
      {rows.map((row) => {
        const hasEnglishName = Boolean(row.name_en) && row.name_en !== row.name;
        const categoryLabel =
          row.category === null || row.category === undefined
            ? t("catalog.noCategory")
            : (categoryName?.get(String(row.category)) ?? String(row.category));

        return (
          <Table.Tr key={row.id}>
            <Table.Td>
              <Stack gap={2}>
                <Text fw={600} size="sm" lh={1.3}>
                  {row.name}
                </Text>
                {hasEnglishName ? (
                  <Text size="xs" c="dimmed">
                    {row.name_en}
                  </Text>
                ) : null}
              </Stack>
            </Table.Td>

            <Table.Td>
              <Text size="sm" c={row.category === null ? "dimmed" : undefined}>
                {categoryLabel}
              </Text>
            </Table.Td>

            <Table.Td>
              <Group gap={6} wrap="nowrap">
                <Badge variant="light" color="basalt" radius="sm">
                  {row.base_unit}
                </Badge>
                <Text size="xs" c="dimmed">
                  {t(UNIT_LABEL_KEY[row.base_unit])}
                </Text>
              </Group>
            </Table.Td>

            <Table.Td ta="right">
              <span className="numeric">{formatDecimalString(row.par_qty_base)}</span>
            </Table.Td>

            <Table.Td ta="right">
              <span className="numeric">{formatDecimalString(row.min_on_hand_base)}</span>
            </Table.Td>

            <Table.Td ta="right">
              <span className="numeric">{formatMoney(row.current_unit_cost)}</span>
            </Table.Td>

            <Table.Td>
              <Badge variant="light" color={row.active === false ? "gray" : "basalt"} radius="sm">
                {row.active === false ? t("filter.inactive") : t("filter.active")}
              </Badge>
            </Table.Td>

            <Table.Td>
              <Group gap={4} justify="flex-end" wrap="nowrap">
                {onPackages ? (
                  <Button variant="subtle" size="compact-sm" onClick={() => onPackages(row)}>
                    {t("catalog.packages.manage")}
                    {row.purchase_packages && row.purchase_packages.length > 0
                      ? ` (${row.purchase_packages.length})`
                      : ""}
                  </Button>
                ) : null}
                {onEdit && onDelete ? (
                  <RowActions
                    permission={MANAGE}
                    name={row.name}
                    onEdit={() => onEdit(row)}
                    onDelete={() => onDelete(row)}
                  />
                ) : null}
              </Group>
            </Table.Td>
          </Table.Tr>
        );
      })}
    </Table.Tbody>
  );
}

export interface IngredientsPageProps {
  view: IngredientsView;
  onViewChange: (next: Partial<IngredientsView>) => void;
}

export function IngredientsPage({ view, onViewChange }: IngredientsPageProps) {
  const t = useT();
  const { can } = useAuth();

  const params: IngredientListParams = {
    page: view.page > 1 ? view.page : undefined,
    search: view.search === "" ? undefined : view.search,
    category: view.category === "" ? undefined : Number(view.category),
    active: view.status === "" ? undefined : view.status === "active",
    ordering: view.ordering === "" ? undefined : view.ordering,
  };

  const query = useIngredients(params);
  // The picker needs the names; the list only carries category ids.
  const categories = useCategories({ active: true });
  const remove = useDeleteIngredient();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Ingredient | undefined>(undefined);
  const [deleting, setDeleting] = useState<Ingredient | undefined>(undefined);
  const [packagesFor, setPackagesFor] = useState<Ingredient | undefined>(undefined);

  const rows = query.data?.rows ?? [];
  const totalPages = query.data?.meta.pages ?? 1;
  const total = query.data?.meta.total;

  const categoryName = new Map(
    (categories.data?.rows ?? []).map((row) => [String(row.id), row.name]),
  );

  const filtered = view.search !== "" || view.category !== "" || view.status !== "";

  return (
    <Stack gap="lg">
      {/* A div, not a <header>: the site banner is the only banner landmark,
          and a second one makes "jump to header" ambiguous. The <h1> already
          carries this block's structure. */}
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Stack gap={4}>
          <Text
            size="xs"
            tt="uppercase"
            c="dimmed"
            style={{ letterSpacing: "var(--tracking-wide)" }}
          >
            {t("catalog.section")}
          </Text>
          <Title order={1} style={{ letterSpacing: "var(--tracking-tight)" }}>
            {t("nav.ingredients")}
          </Title>
          {total !== undefined ? (
            <Text size="sm" c="dimmed">
              {total === 1
                ? t("catalog.count.one")
                : t("catalog.count.other", { count: formatDecimalString(String(total)) })}
            </Text>
          ) : null}
        </Stack>

        {can(MANAGE) ? (
          <Button
            onClick={() => {
              setEditing(undefined);
              setFormOpen(true);
            }}
          >
            {t("catalog.ingredient.new")}
          </Button>
        ) : null}
      </Group>

      <Group align="flex-end" gap="var(--space-4)" wrap="wrap">
        <SearchInput
          value={view.search}
          placeholder={t("filter.searchPlaceholder")}
          onChange={(search) => onViewChange({ search, page: 1 })}
        />
        <Select
          label={t("filter.category")}
          data={[
            { value: "", label: t("filter.all") },
            ...(categories.data?.rows ?? []).map((row) => ({
              value: String(row.id),
              label: row.name,
            })),
          ]}
          value={view.category}
          allowDeselect={false}
          onChange={(value) => onViewChange({ category: value ?? "", page: 1 })}
        />
        <Select
          label={t("filter.status")}
          data={[
            { value: "", label: t("filter.all") },
            { value: "active", label: t("filter.active") },
            { value: "inactive", label: t("filter.inactive") },
          ]}
          value={view.status}
          allowDeselect={false}
          onChange={(value) => onViewChange({ status: value ?? "", page: 1 })}
        />
        {filtered ? (
          <Button
            variant="subtle"
            onClick={() => onViewChange({ search: "", category: "", status: "", page: 1 })}
          >
            {t("filter.clear")}
          </Button>
        ) : null}
      </Group>

      {query.isLoading ? <TableSkeleton /> : null}

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("catalog.empty.title")} hint={t("catalog.empty.hint")} />
      ) : null}

      {query.isSuccess && rows.length > 0 ? (
        <>
          <Table.ScrollContainer minWidth={900}>
            <Table highlightOnHover striped="even" stickyHeader>
              <Table.Thead>
                <Table.Tr>
                  <SortableHeader
                    field="name_es"
                    label={t("catalog.col.name")}
                    ordering={view.ordering}
                    onChange={(ordering) => onViewChange({ ordering, page: 1 })}
                  />
                  <Table.Th>{t("catalog.col.category")}</Table.Th>
                  <SortableHeader
                    field="base_unit"
                    label={t("catalog.col.baseUnit")}
                    ordering={view.ordering}
                    onChange={(ordering) => onViewChange({ ordering, page: 1 })}
                  />
                  <SortableHeader
                    field="par_qty_base"
                    label={t("catalog.col.par")}
                    align="right"
                    ordering={view.ordering}
                    onChange={(ordering) => onViewChange({ ordering, page: 1 })}
                  />
                  <SortableHeader
                    field="min_on_hand_base"
                    label={t("catalog.col.min")}
                    align="right"
                    ordering={view.ordering}
                    onChange={(ordering) => onViewChange({ ordering, page: 1 })}
                  />
                  <SortableHeader
                    field="current_unit_cost"
                    label={t("catalog.col.unitCost")}
                    align="right"
                    ordering={view.ordering}
                    onChange={(ordering) => onViewChange({ ordering, page: 1 })}
                  />
                  <Table.Th>{t("catalog.col.status")}</Table.Th>
                  <Table.Th ta="right">{t("catalog.col.packages")}</Table.Th>
                </Table.Tr>
              </Table.Thead>

              <IngredientRows
                rows={rows}
                categoryName={categoryName}
                onPackages={(row) => setPackagesFor(row)}
                onEdit={(row) => {
                  setEditing(row);
                  setFormOpen(true);
                }}
                onDelete={(row) => setDeleting(row)}
              />
            </Table>
          </Table.ScrollContainer>

          {totalPages > 1 ? (
            <Group justify="center" mt="sm">
              <Pagination
                total={totalPages}
                value={view.page}
                onChange={(page) => onViewChange({ page })}
                withEdges
                aria-label={t("catalog.pagination")}
              />
            </Group>
          ) : null}
        </>
      ) : null}

      {/* Mounted only while open, so the form seeds itself from the row it
          was opened on and leaves no draft behind when it closes. */}
      {formOpen ? (
        <IngredientForm
          opened
          ingredient={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(undefined);
          }}
        />
      ) : null}

      <PackagesModal
        opened={packagesFor !== undefined}
        ingredient={packagesFor}
        onClose={() => setPackagesFor(undefined)}
      />

      <ConfirmDelete
        opened={deleting !== undefined}
        name={deleting?.name ?? ""}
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
    </Stack>
  );
}
