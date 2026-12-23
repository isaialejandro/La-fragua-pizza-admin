import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import type { Movement, Receipt, Stock, StockCount, Waste } from "@/api/inventory";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, failJson, makeIngredient, makeMe, makePackage, okJson, server } from "@/test/server";

import { CountsPage } from "./CountsPage";
import { ReceiptsPage } from "./ReceiptsPage";
import { StockPage } from "./StockPage";
import { WastePage } from "./WastePage";

const URL = {
  stock: "/api/v1/stock/",
  movements: "/api/v1/stock-movements/",
  reverse: "/api/v1/stock-movements/:id/reverse/",
  receipts: "/api/v1/receipts/",
  void: "/api/v1/receipts/:id/void/",
  waste: "/api/v1/waste/",
  counts: "/api/v1/stock-counts/",
  count: "/api/v1/stock-counts/:id/",
  submit: "/api/v1/stock-counts/:id/submit/",
  approve: "/api/v1/stock-counts/:id/approve/",
};

const ALL = [
  "view_stock",
  "view_cost",
  "register_purchase",
  "adjust_stock",
  "register_waste",
  "perform_count",
  "approve_count",
].map((code) => `inventory.${code}`);

const flour: Stock = {
  id: 1,
  ingredient_name: "Harina",
  brand_name: "Caputo",
  category: null,
  base_unit: "g",
  on_hand: "5000.000",
  min_on_hand_base: "10000.000",
  par_qty_base: "50000.000",
  status: "low",
};
const oil: Stock = { ...flour, id: 2, ingredient_name: "Aceite", brand_name: null, status: "ok" };
const page = { total: 1, page: 1, pages: 1 };

function signIn(permissions = ALL) {
  server.use(
    http.get(API.me, () => okJson(makeMe({ permissions }))),
    http.get(URL.stock, () => okJson([flour, oil], page)),
  );
}

/** Records the body and key of each write. */
function capture(method: "post" | "patch" | "delete", url: string, reply: unknown = {}) {
  const sent = vi.fn();
  server.use(
    http[method](url, async ({ request }) => {
      const text = await request.text();
      sent(text ? JSON.parse(text) : null, request.headers.get("Idempotency-Key"));
      return okJson(reply);
    }),
  );
  return sent;
}

const KEY = expect.stringMatching(/^[0-9a-f]{32}$/);
const movement = (extra: Partial<Movement>): Movement =>
  ({
    id: 9,
    ingredient: 1,
    ingredient_name: "Harina",
    base_unit: "g",
    lot: 1,
    delta_base: "5000.000",
    movement_type: "purchase_receive",
    unit_cost_base: null,
    actor_name: "Ana",
    note: "",
    occurred_at: "2026-12-01T12:00:00Z",
    reverses: null,
    reversed_by: null,
    ...extra,
  }) as Movement;

describe("stock", () => {
  it("warns about what is low and filters by status and name", async () => {
    signIn();
    const user = userEvent.setup();
    const { container } = renderWithProviders(<StockPage />);

    expect(await screen.findByText(/1 por debajo del mínimo/)).toBeInTheDocument();
    expect(screen.getAllByText("5 kg")).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();

    await user.selectOptions(screen.getByLabelText("Estado"), "ok");
    expect(screen.queryByText("Harina")).not.toBeInTheDocument();
    expect(screen.getByText("Aceite")).toBeInTheDocument();
  });

  it("shows the history and reverses a movement with a reason", async () => {
    signIn();
    server.use(
      http.get(URL.movements, () =>
        okJson([movement({}), movement({ id: 8, reversed_by: 10 })], page),
      ),
    );
    const sent = capture("post", URL.reverse);
    const user = userEvent.setup();
    renderWithProviders(<StockPage />);

    await user.click(await screen.findByRole("button", { name: "Historial de Harina" }));
    expect(await screen.findByText("Revertido")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revertir" }));
    await user.type(screen.getByLabelText(/Motivo de la reversa/), "mal capturado");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(sent).toHaveBeenCalledWith({ note: "mal capturado" }, KEY));
  });
});

describe("purchases", () => {
  const ingredient = makeIngredient({
    purchase_packages: [makePackage({ id: 7, label: "Costal 25 kg" })],
  });

  it("checks the bill before sending it, then posts every line", async () => {
    signIn();
    server.use(
      http.get(URL.receipts, () => okJson([], page)),
      http.get(API.ingredients, () => okJson([ingredient], page)),
    );
    const sent = capture("post", URL.receipts);
    const user = userEvent.setup();
    renderWithProviders(<ReceiptsPage />);

    await user.click(await screen.findByRole("button", { name: "Registrar compra" }));
    const form = screen.getByRole("dialog", { name: "Registrar compra" });
    await user.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(within(form).getAllByText("Este campo es obligatorio.").length).toBeGreaterThan(3);
    expect(sent).not.toHaveBeenCalled();

    // The first invalid field takes focus on the next frame; type only after that.
    const supplier = within(form).getByLabelText(/^Proveedor/);
    await waitFor(() => expect(supplier).toHaveFocus());
    await user.type(supplier, "costco");
    await within(form).findByRole("option", { name: "Harina 000" });
    await user.selectOptions(within(form).getByLabelText(/^Ingrediente/), "1");
    await user.selectOptions(within(form).getByLabelText("Cómo llegó"), "7");
    await user.type(within(form).getByLabelText(/^Importe del renglón/), "700.50");
    await user.click(within(form).getByRole("textbox", { name: /^Caducidad/ }));
    await user.click(screen.getByRole("button", { name: "Hoy" }));
    await user.type(within(form).getByLabelText(/^Total/), "700.50");
    expect(within(form).getByText(/Renglones más impuestos: \$700\.50/)).toBeInTheDocument();

    await user.click(within(form).getByRole("button", { name: "Agregar renglón" }));
    await user.click(within(form).getByRole("button", { name: "Quitar renglón 2" }));
    await user.click(within(form).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(
        expect.objectContaining({
          supplier_name: "Costco",
          total: "700.50",
          tax_total: "0",
          lines: [expect.objectContaining({ ingredient: 1, package: 7, package_count: 1 })],
        }),
        KEY,
      ),
    );
  });

  it("shows a server complaint about the lines, and voids with a reason", async () => {
    const receipt: Receipt = {
      id: 4,
      supplier_name: "Costco",
      folio: "A-1",
      business_date: "2026-12-01",
      total: "700.00",
      tax_total: "0.00",
      note: "",
      actor_name: "Ana",
      voided_at: null,
      lines: [
        {
          id: 1,
          ingredient: 1,
          ingredient_name: "Harina",
          base_unit: "g",
          qty_base: "25000.000",
          line_total: "700.00",
          lot: 1,
        },
      ],
    };
    signIn();
    server.use(http.get(URL.receipts, () => okJson([receipt], page)));
    server.use(http.post(URL.void, () => failJson(409, "conflict", "Ya se usó.")));
    const user = userEvent.setup();
    renderWithProviders(<ReceiptsPage />);

    await user.click(await screen.findByRole("button", { name: "Compra a Costco" }));
    expect(screen.getByText("25 kg")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Anular compra" }));
    await user.type(screen.getByLabelText(/Motivo de la anulación/), "error");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    expect(await screen.findByText("Ya se usó.")).toBeInTheDocument();
  });
});

describe("waste", () => {
  it("lists entries and records a new one from the chosen ingredient", async () => {
    const entry: Waste = {
      id: 1,
      ingredient: 1,
      ingredient_name: "Harina",
      base_unit: "g",
      qty_base: "250.000",
      reason: "dropped",
      note: "bolsa rota",
      business_date: "2026-12-01",
      actor_name: "Ana",
    };
    signIn();
    server.use(http.get(URL.waste, () => okJson([entry], page)));
    const sent = capture("post", URL.waste);
    const user = userEvent.setup();
    renderWithProviders(<WastePage />);

    expect(await screen.findByText("0.25 kg")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Registrar merma" }));
    const form = screen.getByRole("dialog", { name: "Registrar merma" });
    await within(form).findByRole("option", { name: "Harina" });
    await user.selectOptions(within(form).getByLabelText(/^Ingrediente/), "1");
    expect(within(form).getByText("Hay 5 kg")).toBeInTheDocument();
    await user.type(within(form).getByLabelText(/^Cantidad/), "6");
    expect(within(form).getByText(/Solo hay 5 kg/)).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(sent).not.toHaveBeenCalled();
    await user.clear(within(form).getByLabelText(/^Cantidad/));
    await user.type(within(form).getByLabelText(/^Cantidad/), "1.5");
    await user.selectOptions(within(form).getByLabelText(/^Motivo/), "spoilage");
    await user.click(within(form).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(
        { ingredient: 1, qty: "1.5", unit: "kg", reason: "spoilage", note: "" },
        KEY,
      ),
    );
  });

  it("offers no write button to someone who may only look", async () => {
    signIn(["inventory.view_stock"]);
    server.use(http.get(URL.waste, () => okJson([], page)));
    renderWithProviders(<WastePage />);

    expect(await screen.findByText("Sin mermas registradas.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar merma" })).not.toBeInTheDocument();
  });
});

describe("counts", () => {
  const count = (state: StockCount["state"], counted: string | null): StockCount => ({
    id: 3,
    name: "Semanal",
    state,
    business_date: "2026-12-01",
    submitted_at: null,
    approved_at: null,
    lines: [
      {
        id: 1,
        ingredient: 1,
        ingredient_name: "Harina",
        base_unit: "g",
        counted_qty_base: counted,
        theoretical_qty_base: state === "draft" ? null : "5000.000",
        variance_base: state === "draft" ? null : "-1000.000",
      },
    ],
  });

  it("saves what was typed, then submits it", async () => {
    signIn();
    server.use(http.get(URL.counts, () => okJson([count("draft", null)], page)));
    const saved = capture("patch", URL.count, count("draft", "4000.000"));
    const submitted = capture("post", URL.submit, count("submitted", "4000.000"));
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CountsPage />);

    await user.click(await screen.findByRole("button", { name: "Abrir" }));
    const box = screen.getByLabelText("Contado de Harina");
    await user.type(box, "x");
    expect(screen.getByRole("button", { name: "Guardar borrador" })).toBeDisabled();
    await user.clear(box);
    await user.type(box, "4");
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));

    await waitFor(() => expect(submitted).toHaveBeenCalled());
    expect(saved).toHaveBeenCalledWith({ lines: [{ ingredient: 1, qty: "4", unit: "kg" }] }, null);
  });

  it("shows the differences and approves after asking", async () => {
    signIn();
    server.use(http.get(URL.counts, () => okJson([count("submitted", "4000.000")], page)));
    const approved = capture("post", URL.approve, count("approved", "4000.000"));
    const user = userEvent.setup();
    renderWithProviders(<CountsPage />);

    await user.click(await screen.findByRole("button", { name: "Abrir" }));
    expect(screen.getByText("-1 kg")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aprobar y ajustar" }));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(approved).toHaveBeenCalledWith(null, KEY));
  });

  it("starts a count of every ingredient, and discards one", async () => {
    signIn();
    let rows: StockCount[] = [];
    server.use(
      http.get(URL.counts, () => okJson(rows, page)),
      http.post(URL.counts, async ({ request }) => {
        const body = (await request.json()) as { lines: unknown[] };
        expect(body.lines).toEqual([{ ingredient: 1 }, { ingredient: 2 }]);
        rows = [count("draft", null)];
        return okJson(rows[0]);
      }),
    );
    const gone = capture("delete", URL.count);
    const user = userEvent.setup();
    renderWithProviders(<CountsPage />);

    const start = await screen.findByRole("button", { name: "Nuevo conteo" });
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);
    await user.click(await screen.findByRole("button", { name: "Descartar conteo" }));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(gone).toHaveBeenCalled());
  });
});
