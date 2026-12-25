/**
 * The register: products on the left, the ticket on the right.
 *
 * Laid out from the approved template (docs/design/mockups/caja.html): an
 * order type, a table or address, a kitchen note, product options in a dialog,
 * a discount, a tip, and a payment dialog that works out the change.
 *
 * The arithmetic is not done here. `cart.ts` owns it, in integer cents, and this
 * component renders what it returns (see `lib/money.ts` for why). Validation
 * for the fields is the template's rules (`lib/validate.ts`); the server prices
 * the order itself and refuses a total that does not match its own.
 *
 * Only prices and IVA reach this screen: the menu endpoint carries no cost.
 */

import { useMemo, useState, type FormEvent } from "react";

import { ErrorCode } from "@/api/errors";
import { newIdempotencyKey } from "@/api/mutations";
import {
  CATEGORIES,
  useCreateOrder,
  useMenu,
  type MenuCategory,
  type MenuProduct,
} from "@/api/sales";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useLast } from "@/components/useLast";
import { SmokeDialog } from "@/components/SmokeDialog";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { capitalizeWords } from "@/lib/text";
import { formatMoney } from "@/lib/format";
import { changeDue, fromCents, sumCents, toCents } from "@/lib/money";
import { required, money } from "@/lib/validate";

import {
  addItem,
  lineSubtotal,
  MAX_DISCOUNT_PERCENT,
  removeItem,
  repriced,
  setQuantity,
  totals,
  unavailable,
  MAX_QUANTITY,
  type CartLine,
  type LineOption,
} from "./cart";

type OrderType = "table" | "togo" | "delivery";
type PayMethod = "cash" | "card" | "transfer";
const PAY_LABEL: Record<PayMethod, MessageKey> = {
  cash: "pos.pay.cash",
  card: "pos.pay.card",
  transfer: "pos.transfer",
};

const TABLES = ["3", "7", "9", "12"] as const;
const TIPS = [0, 10, 15] as const;

interface Draft {
  item: MenuProduct;
  /** Null when the product comes in one size. */
  size: number | null;
  extras: readonly number[];
  quantity: number;
  note: string;
}

function ProductTile({ item, onPick }: { item: MenuProduct; onPick: (item: MenuProduct) => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className="pcard"
      disabled={!item.available}
      onClick={() => onPick(item)}
      aria-label={`${item.name}, ${formatMoney(item.price)}`}
    >
      {item.available ? null : <span className="tag neutral sold">{t("pos.soldOut")}</span>}
      <span className="code">{item.name.slice(0, 2).toUpperCase()}</span>
      <span className="name">{item.name}</span>
      <span className="price">{formatMoney(item.price)}</span>
    </button>
  );
}

export function RegisterPage() {
  const { t } = useI18n();
  const [category, setCategory] = useState<MenuCategory>("pizza");
  const [taken, setLines] = useState<readonly CartLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>("table");
  const [table, setTable] = useState("");
  const [customer, setCustomer] = useState("");
  const [address, setAddress] = useState("");
  const [kitchenNote, setKitchenNote] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [tipPercent, setTipPercent] = useState<number>(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [paying, setPaying] = useState(false);
  // One per ticket, so charging again after a lost answer cannot sell it twice.
  const [payKey, setPayKey] = useState(newIdempotencyKey);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [tendered, setTendered] = useState("");
  const [charged, setCharged] = useState<string | null>(null);
  const { can } = useAuth();
  const menuQuery = useMenu();
  const menu = menuQuery.data;
  const create = useCreateOrder();
  const lines = useMemo(() => repriced(taken, menu), [taken, menu]);

  const discountPercent =
    discountText.trim() === "" ? 0 : Math.min(Number(discountText), MAX_DISCOUNT_PERCENT);
  const taxPercent = Number(menu?.iva_percent ?? 0);
  const foot = totals(lines, taxPercent, { discountPercent, tipPercent });
  const visible = (menu?.products ?? []).filter((item) => item.category === category);
  const gone = unavailable(lines, menu);

  // Validation for the ticket's own fields, with the template's rules.
  const tableError = orderType === "table" && table === "" ? t("pos.needTable") : null;
  const addressError =
    orderType === "delivery" ? (required(address) ? t("pos.addressRequired") : null) : null;
  const discountError =
    discountText.trim() !== "" && Number(discountText) > MAX_DISCOUNT_PERCENT
      ? t("pos.discountCap", { max: MAX_DISCOUNT_PERCENT })
      : null;
  const canCharge = foot.itemCount > 0 && !tableError && !addressError && !gone;
  // The summary names what is missing; the field itself carries its own message.
  const ticketWhy =
    foot.itemCount === 0
      ? t("pos.needItems")
      : tableError
        ? t("pos.needTable")
        : addressError
          ? t("pos.needAddress")
          : gone
            ? t("pos.gone", { name: gone.name })
            : "";

  // Cash: blank means the exact amount, not a shortfall.
  const tenderedCode = method === "cash" && tendered.trim() !== "" ? money(tendered) : null;
  const tenderedError = tenderedCode ? t("validate.money") : null;
  const tenderedCents = tendered.trim() !== "" && !tenderedError ? toCents(tendered.trim()) : null;
  const totalCents = toCents(foot.total);
  const short = method === "cash" && tenderedCents !== null && tenderedCents < totalCents;
  const change =
    method === "cash" && tenderedCents !== null && !short
      ? changeDue(tenderedCents, totalCents)
      : 0;

  // Kept while the dialog leaves, so it does not empty as it fades.
  const view = useLast(draft);
  const choices = (menu?.options ?? []).filter((o) => o.category === view?.item.category);
  const sizes = choices.filter((o) => o.kind === "size");
  const extras = choices.filter((o) => o.kind === "extra");
  const chosen = choices.filter((o) => o.id === view?.size || view?.extras.includes(o.id));
  const draftUnit = view
    ? fromCents(
        view.quantity *
          sumCents([toCents(view.item.price), ...chosen.map((o) => toCents(o.price))]),
      )
    : "0.00";

  function openDraft(item: MenuProduct) {
    const first = menu?.options.find((o) => o.category === item.category && o.kind === "size");
    setDraft({ item, size: first?.id ?? null, extras: [], quantity: 1, note: "" });
  }

  function confirmDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const options: LineOption[] = chosen.map((o) => ({
      id: o.id,
      label: o.name,
      priceDelta: o.price,
    }));
    setLines((current) =>
      addItem(current, draft.item, { options, note: draft.note, quantity: draft.quantity }),
    );
    setCharged(null);
    setDraft(null);
  }

  function openPayment() {
    create.reset();
    setPaying(true);
  }

  // It stays open until the answer arrives: the ticket must not change meanwhile.
  const closePayment = () => {
    if (!create.isPending) setPaying(false);
  };

  function finish() {
    create.mutate(
      {
        key: payKey,
        body: {
          order_type: orderType,
          table: orderType === "table" ? table : "",
          customer_name: customer.trim(),
          address: orderType === "delivery" ? address.trim() : "",
          kitchen_note: kitchenNote.trim(),
          payment_method: method,
          discount_percent: discountPercent,
          tip_percent: tipPercent,
          expected_total: foot.total,
          lines: lines.map((line) => ({
            product: line.itemId,
            options: line.options.map((option) => option.id),
            quantity: line.quantity,
            note: line.note.trim(),
          })),
        },
      },
      {
        onSuccess: (order) => {
          setCharged(order.folio);
          setLines([]);
          setTendered("");
          setPaying(false);
          setPayKey(newIdempotencyKey());
          setTipPercent(0);
          setDiscountText("");
          // The next customer must not inherit this one's name, table or address.
          setTable("");
          setCustomer("");
          setAddress("");
          setKitchenNote("");
        },
      },
    );
  }

  const orderTypeLabel =
    orderType === "table"
      ? `${t("pos.table")} ${table}`
      : t(orderType === "togo" ? "pos.type.togo" : "pos.type.delivery");

  return (
    <div className="reg">
      <section className="browse" aria-labelledby="register-title">
        <PageHeader title={t("nav.register")} eyebrow={t("pos.caption")} />

        <div className="seg" role="group" aria-label={t("pos.orderType")}>
          {(["table", "togo", "delivery"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={orderType === type}
              onClick={() => setOrderType(type)}
            >
              {t(
                type === "table"
                  ? "pos.type.table"
                  : type === "togo"
                    ? "pos.type.togo"
                    : "pos.type.delivery",
              )}
            </button>
          ))}
        </div>

        <div className="toolbar" role="group" aria-label={t("pos.categories")}>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              className="chip"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {t(`pos.category.${c}` as MessageKey)}
            </button>
          ))}
        </div>

        {menuQuery.isLoading ? <TableSkeleton /> : null}
        {menuQuery.isError ? (
          <ErrorState error={menuQuery.error} onRetry={() => void menuQuery.refetch()} />
        ) : null}
        {menu && menu.products.length === 0 ? (
          <EmptyState title={t("pos.noMenu")} hint={t("pos.noMenuHint")} />
        ) : null}
        <div className="product-grid">
          {visible.map((item) => (
            <ProductTile key={item.id} item={item} onPick={openDraft} />
          ))}
        </div>
      </section>

      <aside className="ticket" id="ticket" aria-labelledby="ticket-title">
        <div className="ticket-head">
          <div className="page-head" style={{ alignItems: "baseline" }}>
            <div className="eyebrow" id="ticket-title">
              {t("pos.ticket")}
            </div>
            <div className="num muted">{orderTypeLabel}</div>
          </div>
          <div className="grid-form">
            {orderType === "table" ? (
              <div className="field">
                <label htmlFor="table">{t("pos.table")}</label>
                <select
                  id="table"
                  value={table}
                  onChange={(e) => setTable(e.currentTarget.value)}
                  aria-invalid={tableError ? true : undefined}
                >
                  <option value="">{t("pos.tableChoose")}</option>
                  {TABLES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                {tableError ? <span className="err">{tableError}</span> : null}
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="customer">{t("pos.customer")}</label>
              <input
                id="customer"
                value={customer}
                placeholder={t("pos.customerPlaceholder")}
                onChange={(e) => setCustomer(capitalizeWords(e.currentTarget.value))}
              />
            </div>
            {orderType === "delivery" ? (
              <div className="field wide">
                <label htmlFor="address">{t("pos.address")}</label>
                <textarea
                  id="address"
                  value={address}
                  onChange={(e) => setAddress(e.currentTarget.value)}
                  aria-invalid={addressError ? true : undefined}
                />
                {addressError ? <span className="err">{addressError}</span> : null}
              </div>
            ) : null}
            <div className="field wide">
              <label htmlFor="kitchen-note">{t("pos.kitchenNote")}</label>
              <textarea
                id="kitchen-note"
                value={kitchenNote}
                placeholder={t("pos.kitchenNotePlaceholder")}
                onChange={(e) => setKitchenNote(e.currentTarget.value)}
              />
            </div>
          </div>
        </div>

        <div className="lines" aria-live="polite">
          {lines.length === 0 ? <div className="empty">{t("pos.startHint")}</div> : null}
          {lines.map((line) => (
            <div className="line" key={line.key}>
              <span className="n">{line.name}</span>
              <span className="sub">{`${line.quantity} × ${formatMoney(lineSubtotal(line))}`}</span>
              {line.options.length ? (
                <span className="mods">{line.options.map((o) => o.label).join(" · ")}</span>
              ) : null}
              {line.note ? <span className="note">“{line.note}”</span> : null}
              <div className="qty">
                <button
                  type="button"
                  aria-label={t("pos.decrease", { name: line.name })}
                  onClick={() => setLines((c) => setQuantity(c, line.key, line.quantity - 1))}
                >
                  −
                </button>
                <span>{line.quantity}</span>
                <button
                  type="button"
                  aria-label={t("pos.increase", { name: line.name })}
                  onClick={() => setLines((c) => setQuantity(c, line.key, line.quantity + 1))}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                className="iconbtn"
                aria-label={t("pos.removeLine", { name: line.name })}
                onClick={() => setLines((c) => removeItem(c, line.key))}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <div className="totals">
          <div className="trow">
            <span>{t("pos.subtotal")}</span>
            <span className="num">{formatMoney(foot.subtotal)}</span>
          </div>
          {can("sales.apply_discount") ? (
            <>
              <div className="trow">
                <label htmlFor="discount">{t("pos.discount")}</label>
                <span className="disc">
                  <input
                    id="discount"
                    inputMode="numeric"
                    placeholder="0"
                    value={discountText}
                    onChange={(e) => setDiscountText(e.currentTarget.value.replace(/[^0-9]/g, ""))}
                    aria-describedby="discount-msg"
                  />
                  <span>%</span>
                  <span className="num">{formatMoney(foot.discount)}</span>
                </span>
              </div>
              {discountError ? (
                <div className="why" id="discount-msg">
                  {discountError}
                </div>
              ) : null}
            </>
          ) : null}
          <div className="trow">
            <span>{t("pos.tax", { rate: String(taxPercent) })}</span>
            <span className="num">{formatMoney(foot.tax)}</span>
          </div>
          <div className="trow">
            <span>{t("pos.tip")}</span>
            <span className="tips" role="group" aria-label={t("pos.tip")}>
              {TIPS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={tipPercent === p}
                  onClick={() => setTipPercent(p)}
                >
                  {p === 0 ? "0" : `${p}%`}
                </button>
              ))}
              <span className="num">{formatMoney(foot.tip)}</span>
            </span>
          </div>
          <div className="trow big">
            <span>{t("pos.total")}</span>
            <span className="figure">{formatMoney(foot.total)}</span>
          </div>
          <div className="why" aria-live="polite">
            {canCharge ? "" : ticketWhy}
          </div>
          <button type="button" className="pay" disabled={!canCharge} onClick={openPayment}>
            {t("pos.charge", { count: foot.itemCount })}
          </button>
          {charged ? (
            <div className="alert ok" role="status">
              {t("pos.saved", { id: charged })}
            </div>
          ) : null}
          <button
            type="button"
            className="btn ghost"
            style={{ width: "100%" }}
            onClick={() => {
              setLines([]);
              setPayKey(newIdempotencyKey());
            }}
            disabled={lines.length === 0}
          >
            {t("pos.clear")}
          </button>
        </div>
      </aside>

      <SmokeDialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={view?.item.name ?? ""}
        subtitle={t("pos.customize")}
        footer={
          <>
            <button type="button" className="btn" data-close onClick={() => setDraft(null)}>
              {t("action.cancel")}
            </button>
            <button type="submit" form="draft-form" className="btn primary">
              {t("pos.addToTicket")}
            </button>
          </>
        }
      >
        {view ? (
          <form
            id="draft-form"
            onSubmit={confirmDraft}
            className="grid-form"
            style={{ gridTemplateColumns: "1fr" }}
          >
            {sizes.length > 0 ? (
              <fieldset className="field" style={{ border: 0, padding: 0 }}>
                <legend className="lbl">{t("pos.size")}</legend>
                <div className="opts">
                  {sizes.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="opt-btn"
                      aria-pressed={view.size === s.id}
                      onClick={() => setDraft({ ...view, size: s.id })}
                    >
                      <span>{s.name}</span>
                      <span className="p">
                        {toCents(s.price) === 0 ? t("pos.included") : `+${formatMoney(s.price)}`}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : null}
            {extras.length > 0 ? (
              <fieldset className="field" style={{ border: 0, padding: 0 }}>
                <legend className="lbl">{t("pos.extras")}</legend>
                <div className="opts">
                  {extras.map((e) => {
                    const on = view.extras.includes(e.id);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        className="opt-btn"
                        aria-pressed={on}
                        onClick={() =>
                          setDraft({
                            ...view,
                            extras: on
                              ? view.extras.filter((k) => k !== e.id)
                              : [...view.extras, e.id],
                          })
                        }
                      >
                        <span>{e.name}</span>
                        <span className="p">+{formatMoney(e.price)}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}
            <div className="stepper">
              <button
                type="button"
                aria-label={t("pos.decrease", { name: view.item.name })}
                onClick={() => setDraft({ ...view, quantity: Math.max(1, view.quantity - 1) })}
              >
                −
              </button>
              <span>{view.quantity}</span>
              <button
                type="button"
                aria-label={t("pos.increase", { name: view.item.name })}
                onClick={() =>
                  setDraft({ ...view, quantity: Math.min(MAX_QUANTITY, view.quantity + 1) })
                }
              >
                +
              </button>
            </div>
            <div className="field">
              <label htmlFor="line-note">{t("pos.lineNote")}</label>
              <textarea
                id="line-note"
                value={view.note}
                onChange={(e) => setDraft({ ...view, note: e.currentTarget.value })}
              />
            </div>
            <div className="trow big">
              <span>{t("pos.subtotal")}</span>
              <span className="figure">{formatMoney(draftUnit)}</span>
            </div>
          </form>
        ) : null}
      </SmokeDialog>

      <SmokeDialog
        open={paying}
        onClose={closePayment}
        title={t("pos.payTitle")}
        subtitle={orderTypeLabel}
        footer={
          <>
            <button type="button" className="btn" data-close onClick={closePayment}>
              {t("pos.back")}
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={short || create.isPending}
              onClick={finish}
            >
              {t("pos.confirmCharge")}
            </button>
          </>
        }
      >
        {create.error?.code === ErrorCode.idempotencyKeyReused ? (
          <p className="alert err" role="alert">
            {t("pos.alreadySold")}
          </p>
        ) : create.isError ? (
          <ErrorState error={create.error} />
        ) : null}
        <div className="trow big" style={{ margin: 0 }}>
          <span>{t("pos.paidFor")}</span>
          <span className="figure">{formatMoney(foot.total)}</span>
        </div>
        <div className="field" role="group" aria-label={t("pos.method")}>
          <div className="methods">
            {(["cash", "card", "transfer"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={method === m}
                onClick={() => setMethod(m)}
              >
                {t(PAY_LABEL[m])}
              </button>
            ))}
          </div>
        </div>
        {method === "cash" ? (
          <div className="field big-field">
            <label htmlFor="tender">{t("pos.tendered")}</label>
            <input
              id="tender"
              inputMode="decimal"
              placeholder="0.00"
              value={tendered}
              onChange={(e) => setTendered(e.currentTarget.value)}
              aria-invalid={tenderedError || short ? true : undefined}
            />
            {tenderedError ? <span className="err">{tenderedError}</span> : null}
            {short ? (
              <span className="err">
                {t("pos.from", {
                  amount: formatMoney(fromCents(totalCents - (tenderedCents ?? 0))),
                })}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="change">
          <span>{t("pos.change")}</span>
          <span className="figure">{formatMoney(fromCents(change))}</span>
        </div>
        {short ? <div className="alert err">{t("pos.shortAlert")}</div> : null}
      </SmokeDialog>
    </div>
  );
}
