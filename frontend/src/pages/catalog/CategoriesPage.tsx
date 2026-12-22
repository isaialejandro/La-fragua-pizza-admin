/**
 * Categories.
 *
 * The same container/presentational split the ingredients screen uses: the
 * route binds the URL, this component owns the query and the dialogs, and the
 * table is a pure function of its rows.
 *
 * Every write button is gated on `catalog.manage_categories`, which is a
 * different permission from the one that lets somebody read this list -- a
 * cook may look at how the catalogue is grouped without being able to
 * reorganise it.
 */

import { Badge, Button, Group, Pagination, Stack, Table, Text, Title } from "@mantine/core";
import { useState } from "react";

import { useDeleteCategory } from "@/api/mutations";
import { useCategories, type Category, type CategoryListParams } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { RowActions } from "@/components/RowActions";
import { SearchInput } from "@/components/SearchInput";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import { formatDecimalString } from "@/lib/format";
import { CategoryForm } from "./CategoryForm";

const MANAGE = "catalog.manage_categories";

export interface CategoriesPageProps {
  page: number;
  search: string;
  onPageChange: (page: number) => void;
  onSearchChange: (search: string) => void;
}

export function CategoriesPage({
  page,
  search,
  onPageChange,
  onSearchChange,
}: CategoriesPageProps) {
  const t = useT();
  const { can } = useAuth();
  const params: CategoryListParams = {
    page: page > 1 ? page : undefined,
    search: search === "" ? undefined : search,
    ordering: "sort_order",
  };
  const query = useCategories(params);
  const remove = useDeleteCategory();

  const [editing, setEditing] = useState<Category | undefined>(undefined);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Category | undefined>(undefined);

  const rows = query.data?.rows ?? [];
  const total = query.data?.meta.total;
  const totalPages = query.data?.meta.pages ?? 1;

  function openNew() {
    setEditing(undefined);
    setFormOpen(true);
  }

  function openEdit(row: Category) {
    setEditing(row);
    setFormOpen(true);
  }

  return (
    <Stack gap="lg">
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
            {t("catalog.categories.title")}
          </Title>
          {total !== undefined ? (
            <Text size="sm" c="dimmed">
              {total === 1
                ? t("catalog.categories.count.one")
                : t("catalog.categories.count.other", {
                    count: formatDecimalString(String(total)),
                  })}
            </Text>
          ) : null}
        </Stack>

        {can(MANAGE) ? <Button onClick={openNew}>{t("catalog.categories.new")}</Button> : null}
      </Group>

      <Group align="flex-end" gap="var(--space-4)" wrap="wrap">
        <SearchInput value={search} onChange={onSearchChange} />
      </Group>

      {query.isLoading ? <TableSkeleton /> : null}

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.isSuccess && rows.length === 0 ? (
        <EmptyState
          title={t("catalog.categories.empty.title")}
          hint={t("catalog.categories.empty.hint")}
        />
      ) : null}

      {query.isSuccess && rows.length > 0 ? (
        <>
          <Table.ScrollContainer minWidth={560}>
            <Table highlightOnHover striped="even" stickyHeader>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("catalog.categories.name")}</Table.Th>
                  <Table.Th>{t("catalog.categories.slug")}</Table.Th>
                  <Table.Th ta="right">{t("catalog.categories.sortOrder")}</Table.Th>
                  <Table.Th>{t("catalog.col.status")}</Table.Th>
                  <Table.Th ta="right">{t("action.edit")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((row) => (
                  <Table.Tr key={row.id}>
                    <Table.Td>
                      <Stack gap={2}>
                        <Text fw={600} size="sm">
                          {row.name}
                        </Text>
                        {row.name_en && row.name_en !== row.name ? (
                          <Text size="xs" c="dimmed">
                            {row.name_en}
                          </Text>
                        ) : null}
                      </Stack>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {row.slug}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">{row.sort_order}</span>
                    </Table.Td>
                    <Table.Td>
                      <Badge
                        variant="light"
                        color={row.active === false ? "gray" : "basalt"}
                        radius="sm"
                      >
                        {row.active === false ? t("filter.inactive") : t("filter.active")}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <RowActions
                        permission={MANAGE}
                        name={row.name}
                        onEdit={() => openEdit(row)}
                        onDelete={() => setDeleting(row)}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>

          {totalPages > 1 ? (
            <Group justify="center" mt="sm">
              <Pagination
                total={totalPages}
                value={page}
                onChange={onPageChange}
                withEdges
                aria-label={t("catalog.categories.pagination")}
              />
            </Group>
          ) : null}
        </>
      ) : null}

      {/* Mounted only while open, so the form seeds from the row it was
          opened on and keeps no draft after it closes. */}
      {formOpen ? (
        <CategoryForm
          opened
          category={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(undefined);
          }}
        />
      ) : null}

      <ConfirmDelete
        opened={deleting !== undefined}
        name={deleting?.name ?? ""}
        error={remove.error}
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) {
            remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) });
          }
        }}
        onClose={() => {
          setDeleting(undefined);
          remove.reset();
        }}
      />
    </Stack>
  );
}
