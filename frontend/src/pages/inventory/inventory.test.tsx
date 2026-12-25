import { useState } from "react";
import { STOCK_LIST } from "@/lib/listSpecs";
import { toListView } from "@/lib/listState";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import type { Movement, Receipt, Stock, StockCount, Waste } from "@/api/inventory";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, failJson, makeIngredient, makeMe, makePackage, okJson, server } from "@/test/server";

import { WasteCostPanel } from "../dashboard/WasteCostPanel";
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
  voidWaste: "/api/v1/waste/:id/void/",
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
    http.get(`${URL.stock}summary/`, () => okJson({ out: 0, low: 1, below_par: 0, ok: 1 })),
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

/** Holds the list state the route keeps in the URL. */
function Stockroom() {
  const [view, setView] = useState(() => toListView({}, STOCK_LIST));
  return (
    <StockPage view={view} onViewChange={(change) => setView((was) => ({ ...was, ...change }))} />
  );
}

describe("stock", () => {
  it("warns about what is low and asks the server to filter", async () => {
    signIn();
    const asked: URLSearchParams[] = [];
    server.use(
      http.get(URL.stock, ({ request }) => {
        const params = new globalThis.URL(request.url).searchParams;
        asked.push(params);
        return okJson(params.get("filter") === "status:in:ok" ? [oil] : [flour, oil], page);
      }),
    );
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Stockroom />);

    expect(await screen.findByText(/1 por debajo del mínimo/)).toBeInTheDocument();
    expect(await screen.findByText("Harina")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole("button", { name: "Agregar filtro" }));
    await user.selectOptions(screen.getByLabelText("Campo"), "status");
    await user.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Elige o escribe un valor.");
    await user.click(screen.getByLabelText("Suficiente"));
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(screen.queryByText("Harina")).not.toBeInTheDocument());
    expect(screen.getByText("Aceite")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ordenar por Existencia" }));
    await waitFor(() => expect(asked.at(-1)?.get("ordering")).toBe("on_hand"));
    expect(asked.at(-1)?.get("filter")).toBe("status:in:ok");

    await user.click(screen.getByRole("button", { name: /^Quitar filtro: Estado/ }));
    expect(await screen.findByText("Harina")).toBeInTheDocument();
  });

  it("says when the search text is too short to search", async () => {
    signIn();
    const user = userEvent.setup();
    renderWithProviders(<Stockroom />);

    await user.type(await screen.findByLabelText("Buscar"), "ha");

    expect(screen.getByText("Escribe al menos 3 letras para buscar.")).toBeInTheDocument();
  });

  it("reaches rows past the first page", async () => {
    signIn();
    const asked: (string | null)[] = [];
    server.use(
      http.get(URL.stock, ({ request }) => {
        asked.push(new globalThis.URL(request.url).searchParams.get("page"));
        return okJson([flour], { total: 120, page: 1, pages: 3 });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<Stockroom />);

    expect(await screen.findByText("120 en total")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => expect(asked.at(-1)).toBe("3"));
  });

  it("shows the history and reverses a movement with a reason", async () => {
    signIn();
    server.use(
      http.get(URL.movements, () =>
        // A purchase's own row is corrected on the purchase, so only the first can be reversed.
        okJson(
          [movement({}), movement({ id: 8, reversed_by: 10 }), movement({ source: "receipt" })],
          page,
        ),
      ),
    );
    const sent = capture("post", URL.reverse);
    const user = userEvent.setup();
    renderWithProviders(<Stockroom />);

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

  it("creates an ingredient from the bill line, only for someone allowed to", async () => {
    signIn([...ALL, "catalog.manage_products"]);
    let rows = [ingredient];
    server.use(
      http.get(URL.receipts, () => okJson([], page)),
      http.get(API.ingredients, () => okJson(rows, page)),
      http.get("/api/v1/ingredients/2/", () => okJson(rows[1])),
      http.post(API.ingredients, () => {
        const salt = makeIngredient({ id: 2, name: "Sal", purchase_packages: [] });
        rows = [ingredient, salt];
        return okJson(salt);
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<ReceiptsPage />);

    await user.click(await screen.findByRole("button", { name: "Registrar compra" }));
    const bill = screen.getByRole("dialog", { name: "Registrar compra" });
    await user.type(within(bill).getByLabelText(/^Total/), "12");
    await user.click(within(bill).getByRole("button", { name: "Nuevo ingrediente" }));
    const form = screen.getByRole("dialog", { name: "Nuevo ingrediente" });
    await user.type(within(form).getByLabelText(/^Nombre/), "Sal");
    await user.click(within(form).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(within(bill).getByRole("combobox", { name: /^Ingrediente/ })).toHaveValue("Sal"),
    );
    expect(within(bill).getByLabelText(/^Total/)).toHaveValue("12");
    expect(
      await within(bill).findByRole("button", { name: "Nueva presentación" }),
    ).toBeInTheDocument();
  });

  it("draws no create button without the permission", async () => {
    signIn();
    server.use(
      http.get(URL.receipts, () => okJson([], page)),
      http.get(API.ingredients, () => okJson([ingredient], page)),
    );
    const user = userEvent.setup();
    renderWithProviders(<ReceiptsPage />);

    await user.click(await screen.findByRole("button", { name: "Registrar compra" }));
    expect(screen.queryByRole("button", { name: "Nuevo ingrediente" })).not.toBeInTheDocument();
  });

  it("checks the bill before sending it, then posts every line", async () => {
    signIn();
    const searched: (string | null)[] = [];
    server.use(
      http.get(URL.receipts, () => okJson([], page)),
      http.get(API.ingredients, ({ request }) => {
        searched.push(new globalThis.URL(request.url).searchParams.get("search"));
        return okJson([ingredient], page);
      }),
      http.get("/api/v1/ingredients/1/", () => okJson(ingredient)),
    );
    const sent = capture("post", URL.receipts);
    const user = userEvent.setup();
    renderWithProviders(<ReceiptsPage />);

    await user.click(await screen.findByRole("button", { name: "Registrar compra" }));
    const form = screen.getByRole("dialog", { name: "Registrar compra" });
    await user.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(within(form).getAllByText("Este campo es obligatorio.").length).toBeGreaterThan(3);
    expect(sent).not.toHaveBeenCalled();

    // The first invalid field takes focus on the next frame; type only after that. The dialog
    // focused it on opening too, so waiting for focus alone would not wait for the frame.
    const supplier = within(form).getByLabelText(/^Proveedor/);
    await new Promise((frame) => requestAnimationFrame(frame));
    expect(supplier).toHaveFocus();
    await user.type(supplier, "costco");
    // Searched on the server: a long catalogue does not fit in one page.
    await user.type(within(form).getByRole("combobox", { name: /^Ingrediente/ }), "har");
    await waitFor(() => expect(searched).toContain("har"));
    await user.click(await within(form).findByRole("option", { name: "Harina 000" }));
    await user.selectOptions(await within(form).findByLabelText("Cómo llegó"), "7");
    await user.type(within(form).getByLabelText(/^Importe del renglón/), "700.50");
    await user.click(within(form).getByRole("textbox", { name: /^Caducidad/ }));
    await user.click(screen.getByRole("button", { name: "Hoy" }));
    await user.type(within(form).getByLabelText(/^Total/), "700.50");
    await user.click(within(form).getByRole("checkbox", { name: "Llegó dañado" }));
    await user.type(within(form).getByLabelText(/^Cantidad dañada/), "1");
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
          lines: [
            expect.objectContaining({
              ingredient: 1,
              package: 7,
              package_count: 1,
              damaged: { qty: "1", unit: "kg", reason: "quality", note: "" },
            }),
          ],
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
  it("shows the money lost on the overview, by reason", async () => {
    signIn();
    server.use(
      http.get("/api/v1/waste/summary/", () =>
        okJson({ days: 30, total: "12.50", by_reason: [{ reason: "quality", cost: "12.50" }] }),
      ),
    );
    const { container } = renderWithProviders(<WasteCostPanel />);

    expect(await screen.findByRole("cell", { name: "$12.50" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /últimos 30 días/ })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("lists entries and records a new one from the chosen ingredient", async () => {
    const entry: Waste = {
      id: 1,
      ingredient: 1,
      ingredient_name: "Harina",
      base_unit: "g",
      qty_base: "250.000",
      reason: "dropped",
      note: "bolsa rota",
      cost: "12.50",
      business_date: "2026-12-01",
      actor_name: "Ana",
      voided_at: null,
      void_reason: "",
      voided_by_name: null,
    };
    signIn();
    const searched: string[] = [];
    server.use(
      http.get(URL.waste, () => okJson([entry], page)),
      http.get("/api/v1/stock/1/", () => okJson(flour)),
      http.get(URL.stock, ({ request }) => {
        const term = new globalThis.URL(request.url).searchParams.get("search");
        searched.push(term ?? "");
        return okJson(term ? [flour] : [flour, oil], page);
      }),
    );
    const sent = capture("post", URL.waste);
    const user = userEvent.setup();
    renderWithProviders(<WastePage />);

    expect(await screen.findByText("0.25 kg")).toBeInTheDocument();
    expect(await screen.findByText("$12.50")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Registrar merma" }));
    const form = screen.getByRole("dialog", { name: "Registrar merma" });
    const box = within(form).getByRole("combobox", { name: /^Ingrediente/ });
    await user.type(box, "ha");
    expect(within(form).getByText(/al menos 3 letras/)).toBeInTheDocument();
    // The list is not narrowed yet, so Enter must not take its first row.
    await new Promise((done) => setTimeout(done, 350));
    await user.keyboard("{Enter}");
    expect(box).toHaveValue("ha");
    await user.type(box, "r");
    await waitFor(() => expect(searched).toContain("har"));
    // Waits out the debounce, then picks with the keyboard.
    await new Promise((done) => setTimeout(done, 350));
    await user.keyboard("{Enter}");
    expect(box).toHaveValue("Harina");
    expect(await within(form).findByText("Hay 5 kg")).toBeInTheDocument();
    // Escape closes the list, not the dialog; text that chose nothing is dropped.
    await user.type(box, "zzz");
    await user.keyboard("{Escape}");
    expect(box).toHaveValue("Harina");
    expect(form).toBeInTheDocument();
    await user.type(within(form).getByLabelText(/^Cantidad/), "6");
    expect(within(form).getByText(/Solo hay 5 kg/)).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(sent).not.toHaveBeenCalled();
    // The refused save moves focus on the next frame; typing across it loses characters.
    await new Promise((frame) => requestAnimationFrame(frame));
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

  it("voids a whole entry with a reason, and marks one already void", async () => {
    const entry = {
      id: 1,
      ingredient: 1,
      ingredient_name: "Harina",
      base_unit: "g",
      qty_base: "250.000",
      reason: "dropped",
      note: "",
      business_date: "2026-12-01",
      actor_name: "Ana",
      voided_at: null,
      void_reason: "",
      voided_by_name: null,
    } as Waste;
    const gone: Waste = {
      ...entry,
      id: 2,
      voided_at: "2026-12-02T12:00:00Z",
      void_reason: "duplicada",
      voided_by_name: "Luis",
    };
    signIn();
    server.use(http.get(URL.waste, () => okJson([entry, gone], page)));
    const sent = capture("post", URL.voidWaste);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<WastePage />);

    expect(await screen.findByText(/duplicada/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Anular merma/ })).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: /^Anular merma/ }));
    await user.type(screen.getByLabelText(/Motivo de la anulación/), "era de otro día");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(sent).toHaveBeenCalledWith({ note: "era de otro día" }, KEY));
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
        // The server lists the ingredients: a page of stock would miss some.
        expect(Object.keys((await request.json()) as object)).toEqual(["name"]);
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
