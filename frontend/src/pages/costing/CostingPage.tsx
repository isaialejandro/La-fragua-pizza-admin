/** Costing: the calculation base table, the sale products, and sizes and extras. */

import {
  useMenuOptions,
  useParameters,
  usePublishPrice,
  useSaleProducts,
  type MenuOption,
  type Parameter,
  type SaleProduct,
} from "@/api/sales";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useI18n } from "@/i18n/context";
import { formatMoney, formatUnitMoney } from "@/lib/format";
import { shiftDecimal } from "@/lib/units";

import { OptionForm } from "./OptionForm";
import { ParameterForm } from "./ParameterForm";
import { ProductForm } from "./ProductForm";

export function CostingPage() {
  const { t } = useI18n();

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.costing")}
        eyebrow={t("nav.section.catalog")}
        caption={t("cost.caption")}
      />
      <Parameters />
      <Products />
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

function Products() {
  const { t } = useI18n();
  const { can } = useAuth();
  const query = useSaleProducts();
  const publish = usePublishPrice();
  const form = useDialog<SaleProduct>();
  const rows = query.data?.rows ?? [];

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
      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {publish.isError ? <ErrorState error={publish.error} /> : null}
      {query.isSuccess && rows.length === 0 ? (
        <div className="empty">{t("cost.noProducts")}</div>
      ) : null}
      {rows.length > 0 ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("cost.product")}</th>
                <th className="r">{t("cost.unitCost")}</th>
                <th className="r">{t("cost.computed")}</th>
                <th className="r">{t("cost.published")}</th>
                <th>
                  <span className="sr">{t("cost.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label={t("cost.product")}>
                    <div>
                      <strong>{row.name}</strong>
                      {row.active ? null : <span className="cell-sub">{t("cost.inactive")}</span>}
                    </div>
                  </td>
                  <td data-label={t("cost.unitCost")} className="r num">
                    {row.computed ? formatUnitMoney(row.computed.cost) : "—"}
                  </td>
                  <td data-label={t("cost.computed")} className="r num">
                    {row.computed ? formatMoney(row.computed.price) : "—"}
                  </td>
                  <td data-label={t("cost.published")} className="r num">
                    {row.price ? formatMoney(row.price) : "—"}
                  </td>
                  <td className="noLabel">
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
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
