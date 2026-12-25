/** Costing: the calculation base table, the sale products, and sizes and extras. */

import {
  CATEGORIES,
  useMenuOptions,
  useParameters,
  usePublishPrice,
  useSaleProducts,
  type MenuOption,
  type Parameter,
  type SaleProduct,
} from "@/api/sales";
import { useAuth } from "@/auth/context";
import { DataList, type Column } from "@/components/DataList";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useI18n } from "@/i18n/context";
import { formatMoney, formatUnitMoney } from "@/lib/format";
import type { ListView } from "@/lib/listState";
import { shiftDecimal } from "@/lib/units";

import { OptionForm } from "./OptionForm";
import { ParameterForm } from "./ParameterForm";
import { ProductForm } from "./ProductForm";

/** The page's URL holds the state of its one long list, the products. */
export interface CostingPageProps {
  view: ListView;
  onViewChange: (change: Partial<ListView>) => void;
}

export function CostingPage(props: CostingPageProps) {
  const { t } = useI18n();

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.costing")}
        eyebrow={t("nav.section.catalog")}
        caption={t("cost.caption")}
      />
      <Parameters />
      <Products {...props} />
      <Options />
    </div>
  );
}

function Parameters() {
  const { t } = useI18n();
  const { can } = useAuth();
  const query = useParameters();
  const form = useDialog<Parameter>();
  const rows = query.data?.rows ?? [];
  const missing = rows.some((row) => row.value === null);

  return (
    <section className="panel" aria-labelledby="cost-params">
      <header>
        <h2 id="cost-params">{t("cost.params")}</h2>
      </header>
      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {missing ? <div className="alert">{t("cost.missingParams")}</div> : null}
      {rows.length > 0 ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("cost.parameter")}</th>
                <th className="r">{t("cost.value")}</th>
                <th>{t("cost.origin")}</th>
                <th>
                  <span className="sr">{t("cost.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const name = t(`cost.param.${row.key}`);
                return (
                  <tr key={row.key}>
                    <td data-label={t("cost.parameter")}>{name}</td>
                    <td data-label={t("cost.value")} className="r num">
                      {row.value === null ? "—" : shiftDecimal(row.value, 0)}
                    </td>
                    <td data-label={t("cost.origin")}>
                      {row.source ? (
                        t(`cost.${row.source}`)
                      ) : (
                        <StatusBadge tone="warn">{t("cost.missing")}</StatusBadge>
                      )}
                    </td>
                    <td className="noLabel">
                      <div className="acts">
                        {can("sales.manage_costing") ? (
                          <button
                            type="button"
                            className="btn sm"
                            aria-label={t("cost.adjust", { name })}
                            onClick={() => form.show(row)}
                          >
                            {t("action.edit")}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {form.value ? (
        <ParameterForm
          key={form.round}
          opened={form.open}
          parameter={form.value}
          onClose={form.hide}
        />
      ) : null}
    </section>
  );
}

function Products({ view, onViewChange }: CostingPageProps) {
  const { t } = useI18n();
  const { can } = useAuth();
  const query = useSaleProducts(view);
  const publish = usePublishPrice();
  const form = useDialog<SaleProduct>();
  const narrowed = view.search !== "" || view.filters.length > 0;

  const columns: [Column<SaleProduct>, ...Column<SaleProduct>[]] = [
    {
      key: "name",
      label: t("cost.product"),
      sort: "name",
      cell: (row) => <strong>{row.name}</strong>,
    },
    {
      key: "category",
      label: t("cost.category"),
      sort: "category",
      cell: (row) => t(`pos.category.${row.category}`),
    },
    {
      key: "cost",
      label: t("cost.unitCost"),
      numeric: true,
      cell: (row) => (row.computed ? formatUnitMoney(row.computed.cost) : "—"),
    },
    {
      key: "computed",
      label: t("cost.computed"),
      numeric: true,
      cell: (row) => (row.computed ? formatMoney(row.computed.price) : "—"),
    },
    {
      key: "price",
      label: t("cost.published"),
      sort: "price",
      numeric: true,
      cell: (row) => (row.price ? formatMoney(row.price) : "—"),
    },
    {
      key: "active",
      label: t("order.status"),
      cell: (row) => (
        <StatusBadge tone={row.active ? "ok" : "neutral"}>
          {t(row.active ? "cost.active" : "cost.inactive")}
        </StatusBadge>
      ),
    },
  ];

  return (
    <section className="panel" aria-labelledby="cost-products">
      <header>
        <h2 id="cost-products">{t("cost.products")}</h2>
        {can("sales.manage_costing") ? (
          <button type="button" className="btn primary" onClick={() => form.show()}>
            {t("cost.newProduct")}
          </button>
        ) : null}
      </header>
      {publish.isError ? <ErrorState error={publish.error} /> : null}
      <DataList
        columns={columns}
        filters={[
          { field: "name", label: t("cost.product"), kind: "text" },
          {
            field: "category",
            label: t("cost.category"),
            kind: "choice",
            options: CATEGORIES.map((value) => ({ value, label: t(`pos.category.${value}`) })),
          },
          { field: "available", label: t("cost.available"), kind: "boolean" },
          { field: "active", label: t("cost.active"), kind: "boolean" },
        ]}
        searchPlaceholder={t("cost.search")}
        rowKey={(row) => row.id}
        actions={(row) => (
          <div className="acts">
            <PublishAction
              row={row}
              pending={publish.isPending}
              onPublish={(price) => publish.mutate({ id: row.id, price })}
            />
            {can("sales.manage_costing") ? (
              <button
                type="button"
                className="btn sm"
                aria-label={t("cost.editProduct", { name: row.name })}
                onClick={() => form.show(row)}
              >
                {t("action.edit")}
              </button>
            ) : null}
          </div>
        )}
        query={query}
        view={view}
        onViewChange={onViewChange}
        empty={
          narrowed
            ? { title: t("list.noMatch"), hint: t("list.noMatchHint") }
            : { title: t("cost.noProducts"), hint: t("cost.noProductsHint") }
        }
        label={t("cost.products")}
      />
      {form.round > 0 ? (
        <ProductForm key={form.round} opened={form.open} product={form.value} onClose={form.hide} />
      ) : null}
    </section>
  );
}

function PublishAction({
  row,
  pending,
  onPublish,
}: {
  row: SaleProduct;
  pending: boolean;
  onPublish: (price: string) => void;
}) {
  const { t } = useI18n();
  const { can } = useAuth();
  if (!row.computed) return null;
  if (row.computed.price === row.price) {
    return <span className="hint">{t("cost.upToDate")}</span>;
  }
  if (!can("sales.manage_prices")) return null;

  const { price } = row.computed;
  const shown = formatMoney(price);
  return (
    <button
      type="button"
      className="btn sm"
      disabled={pending}
      aria-label={t("cost.publishLabel", { price: shown, name: row.name })}
      onClick={() => onPublish(price)}
    >
      {t("cost.publish", { price: shown })}
    </button>
  );
}

function Options() {
  const { t } = useI18n();
  const { can } = useAuth();
  const query = useMenuOptions();
  const form = useDialog<MenuOption>();
  const rows = query.data?.rows ?? [];

  return (
    <section className="panel" aria-labelledby="cost-options">
      <header>
        <h2 id="cost-options">{t("cost.options")}</h2>
        {can("sales.manage_costing") ? (
          <button type="button" className="btn" onClick={() => form.show()}>
            {t("cost.newOption")}
          </button>
        ) : null}
      </header>
      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {rows.length > 0 ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("cost.name")}</th>
                <th>{t("cost.category")}</th>
                <th className="r">{t("cost.addsPrice")}</th>
                <th className="r">{t("cost.addsCost")}</th>
                <th>
                  <span className="sr">{t("cost.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label={t("cost.name")}>
                    <div>
                      <strong>{row.name}</strong>
                      <span className="cell-sub">
                        {t(row.kind === "size" ? "pos.size" : "cost.extra")}
                        {row.active ? "" : ` · ${t("cost.inactive")}`}
                      </span>
                    </div>
                  </td>
                  <td data-label={t("cost.category")}>{t(`pos.category.${row.category}`)}</td>
                  <td data-label={t("cost.addsPrice")} className="r num">
                    {formatMoney(row.price)}
                  </td>
                  <td data-label={t("cost.addsCost")} className="r num">
                    {formatUnitMoney(row.cost)}
                  </td>
                  <td className="noLabel">
                    <div className="acts">
                      {can("sales.manage_costing") ? (
                        <button
                          type="button"
                          className="btn sm"
                          aria-label={t("cost.adjust", { name: row.name })}
                          onClick={() => form.show(row)}
                        >
                          {t("action.edit")}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {form.round > 0 ? (
        <OptionForm key={form.round} opened={form.open} option={form.value} onClose={form.hide} />
      ) : null}
    </section>
  );
}
