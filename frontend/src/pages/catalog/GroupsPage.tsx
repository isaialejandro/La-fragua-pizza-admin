/**
 * The list screen for categories and for brands.
 *
 * The route binds the URL, this component owns the query and the dialogs, and
 * every write button is gated on the kind's own manage permission, which is a
 * different one from the permission to read the list.
 */

import { useState } from "react";

import type { Brand, Category, CategoryListParams } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { useDialog } from "@/components/useDialog";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { RowActions } from "@/components/RowActions";
import { SearchInput } from "@/components/SearchInput";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import { formatDecimalString } from "@/lib/format";
import { GroupForm } from "./GroupForm";
import type { GroupKind } from "./groupKinds";

export interface GroupsPageProps {
  page: number;
  search: string;
  onPageChange: (page: number) => void;
  onSearchChange: (search: string) => void;
}

export function GroupsPage({
  kind,
  page,
  search,
  onPageChange,
  onSearchChange,
}: GroupsPageProps & { kind: GroupKind }) {
  const t = useT();
  const { can } = useAuth();
  const params: CategoryListParams = {
    page: page > 1 ? page : undefined,
    search: search === "" ? undefined : search,
    ordering: "sort_order",
  };
  const query = kind.useList(params);
  const remove = kind.useDelete();

  const form = useDialog<Category | Brand>();
  const [deleting, setDeleting] = useState<Category | Brand | undefined>(undefined);

  const rows: readonly (Category | Brand)[] = query.data?.rows ?? [];
  const total = query.data?.meta.total;
  const totalPages = query.data?.meta.pages ?? 1;

  return (
    <div className="content-stack">
      <PageHeader
        title={t(kind.keys.title)}
        eyebrow={t("nav.section.catalog")}
        caption={
          total === undefined
            ? undefined
            : total === 1
              ? t(kind.keys.countOne)
              : t(kind.keys.countOther, {
                  count: formatDecimalString(String(total)),
                })
        }
        actions={
          can(kind.permission) ? (
            <button type="button" className="btn primary" onClick={() => form.show()}>
              {t(kind.keys.create)}
            </button>
          ) : null
        }
      />

      <div className="filters">
        <SearchInput value={search} onChange={onSearchChange} />
      </div>

      {query.isLoading ? <TableSkeleton /> : null}

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t(kind.keys.emptyTitle)} hint={t(kind.keys.emptyHint)} />
      ) : null}

      {query.isSuccess && rows.length > 0 ? (
        <>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("catalog.name")}</th>
                  <th>{t("catalog.categories.slug")}</th>
                  <th className="r">{t("catalog.categories.sortOrder")}</th>
                  <th>{t("catalog.col.status")}</th>
                  <th className="r">{t("catalog.col.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("catalog.name")}>
                      <div>
                        <strong>{row.name}</strong>
                      </div>
                    </td>
                    <td data-label={t("catalog.categories.slug")}>{row.slug}</td>
                    <td data-label={t("catalog.categories.sortOrder")} className="r num">
                      {row.sort_order}
                    </td>
                    <td data-label={t("catalog.col.status")}>
                      <StatusBadge tone={row.active === false ? "neutral" : "ok"}>
                        {row.active === false
                          ? t("catalog.group.inactive")
                          : t("catalog.group.active")}
                      </StatusBadge>
                    </td>
                    <td className="noLabel">
                      <RowActions
                        permission={kind.permission}
                        name={row.name}
                        onEdit={() => form.show(row)}
                        onDelete={() => setDeleting(row)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pager
            page={page}
            pages={totalPages}
            label={t(kind.keys.pagination)}
            onChange={onPageChange}
          />
        </>
      ) : null}

      {form.round > 0 ? (
        <GroupForm
          key={form.round}
          opened={form.open}
          kind={kind}
          row={form.value}
          onClose={form.hide}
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
    </div>
  );
}
