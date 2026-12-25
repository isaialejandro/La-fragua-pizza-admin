import { useState } from "react";

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import type { Breakdown, MenuOption, Parameter, SaleProduct } from "@/api/sales";
import { SALE_PRODUCT_LIST } from "@/lib/listSpecs";
import { toListView } from "@/lib/listState";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, failJson, makeIngredient, makeMe, okJson, server } from "@/test/server";

import { CostingPage } from "./CostingPage";
import { draftErrors, toBody, toDraft } from "./draft";

const COSTING = "/api/v1/costing";
const one = { total: 1, page: 1, pages: 1 };

const computed: Breakdown = {
  base: "42.7000",
  labor: "8.1175",
  electricity: "4.2000",
  water: "0.0200",
  expenses: [{ description: "Gas", amount: "3.0000" }],
  additional: "15.3375",
  cost: "58.0375",
  margin: "87.6525",
  net: "145.69",
  iva: "23.31",
  price: "169.00",
  iva_percent: "16.00",
};

const margherita: SaleProduct = {
  id: 5,
  name: "Margherita",
  category: "pizza",
  available: true,
  active: true,
  batch_yield: 10,
  labor_minutes: 60,
  kwh: "12.000",
  water_litres: "8.000",
  markup_percent: null,
  cost_lines: [
    {
      id: 1,
      kind: "base",
      basis: "unit",
      description: "",
      expense_type: null,
      ingredient: 1,
      amount: null,
      qty_base: "250.000",
      base_unit: "g",
      name: "Harina 000",
      line_total: "7.0000",
    },
    {
      id: 2,
      kind: "expense",
      basis: "batch",
      description: "",
      expense_type: 9,
      ingredient: null,
      amount: "30.0000",
      qty_base: "0.000",
      base_unit: null,
      name: "Gas",
      line_total: "30.0000",
    },
  ],
  price: "149.00",
  computed,
};

const iva: Parameter = {
  key: "iva_percent",
  default: "16.0000",
  custom: null,
  value: "16.0000",
  source: "default",
  note: "LIVA",
};
const burden: Parameter = {
  key: "burden_percent",
  default: null,
  custom: null,
  value: null,
  source: null,
  note: "",
};
const cheese: MenuOption = {
  id: 4,
  category: "pizza",
  kind: "extra",
  name: "Queso extra",
  price: "25.00",
  cost: "0.0000",
  active: true,
};

/** Holds the list state the route keeps in the URL. */
function Costing() {
  const [view, setView] = useState(() => toListView({}, SALE_PRODUCT_LIST));
  return (
    <CostingPage view={view} onViewChange={(change) => setView((was) => ({ ...was, ...change }))} />
  );
}

let posts: { url: string; body: Record<string, unknown> }[] = [];

function serve(
  codes = ["view_costing", "manage_costing", "manage_prices"],
  products: SaleProduct[] = [margherita],
) {
  posts = [];
  const permissions = [
    ...codes.map((code) => `sales.${code}`),
    "catalog.view_catalog",
    "catalog.manage_products",
  ];
  const record = async ({ request }: { request: Request }) => {
    posts.push({
      url: `${request.method} ${new URL(request.url).pathname}`,
      body: (await request.json()) as Record<string, unknown>,
    });
  };
  server.use(
    http.get(API.me, () => okJson(makeMe({ permissions }))),
    http.get(`${COSTING}/parameters/`, () => okJson([iva, burden], one)),
    http.get(`${COSTING}/parameters/history/`, () =>
      okJson(
        [
          {
            id: 1,
            key: "iva_percent",
            source: "default",
            value: "16.0000",
            effective_from: "2014-01-01",
            note: "",
            created_at: "2026-12-24T00:00:00Z",
          },
        ],
        one,
      ),
    ),
    http.get(`${COSTING}/products/`, () => okJson(products, one)),
    http.get(`${COSTING}/options/`, () => okJson([cheese], one)),
    http.get(`${COSTING}/expense-types/`, () =>
      okJson([{ id: 9, name: "Gas", active: true }], one),
    ),
    http.post(`${COSTING}/products/preview/`, () => okJson({ computed })),
    http.post(`${COSTING}/products/:id/publish/`, async (info) => {
      await record(info);
      return okJson(margherita);
    }),
    http.post(`${COSTING}/products/`, async (info) => {
      await record(info);
      return okJson(margherita);
    }),
    http.patch(`${COSTING}/products/:id/`, async (info) => {
      await record(info);
      return okJson(margherita);
    }),
    http.post(`${COSTING}/parameters/`, async (info) => {
      await record(info);
      return okJson({ id: 2 });
    }),
    http.patch(`${COSTING}/options/:id/`, async (info) => {
      await record(info);
      return okJson(cheese);
    }),
    http.post(`${COSTING}/expense-types/`, async (info) => {
      await record(info);
      return okJson({ id: 11, name: "Renta", active: true });
    }),
  );
}

beforeEach(() => serve());

describe("a product draft", () => {
  it("survives a round trip through the form", () => {
    const body = toBody(toDraft(margherita));

    expect(body).toMatchObject({ batch_yield: 10, kwh: "12", markup_percent: null });
    expect(body.cost_lines).toEqual([
      {
        kind: "base",
        basis: "unit",
        description: "",
        expense_type: null,
        ingredient: 1,
        qty: "0.25",
        entry_unit: "kg",
      },
      { kind: "expense", basis: "batch", description: "", expense_type: 9, amount: "30" },
    ]);
  });

  it("reopens a quantity finer than a gram's thousandth of a kilo as it can be saved", () => {
    const [line] = margherita.cost_lines!;
    const draft = toDraft({ ...margherita, cost_lines: [{ ...line!, qty_base: "12.500" }] });

    expect(draft.lines[0]).toMatchObject({ qty: "12.5", unit: "g" });
    expect(draftErrors(draft).l0_qty).toBeNull();
  });

  it("refuses a zero yield, a negative amount and a missing description", () => {
    const draft = toDraft();
    const [line] = draft.lines;
    const errors = draftErrors({
      ...draft,
      name: "X",
      batchYield: "0",
      lines: [{ ...line!, amount: "-1" }],
    });

    expect(Object.keys(errors).filter((key) => errors[key])).toEqual([
      "batch_yield",
      "l0_description",
      "l0_amount",
    ]);
  });
});

describe("the costing screen", () => {
  it("publishes the computed price only when asked", async () => {
    renderWithProviders(<Costing />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Publicar $169.00 para Margherita" }),
    );

    await waitFor(() =>
      expect(posts).toEqual([
        { url: "POST /api/v1/costing/products/5/publish/", body: { price: "169.00" } },
      ]),
    );
  });

  it("shows a refused publication", async () => {
    server.use(
      http.post(`${COSTING}/products/:id/publish/`, () =>
        failJson(409, "conflict", "El precio calculado cambió."),
      ),
    );
    renderWithProviders(<Costing />);

    await userEvent.click(await screen.findByRole("button", { name: /^Publicar/ }));

    expect(await screen.findByText("El precio calculado cambió.")).toBeInTheDocument();
  });

  it("offers no edit or publication to someone who may only look", async () => {
    serve(["view_costing"]);
    renderWithProviders(<Costing />);

    expect(await screen.findByText("$58.0375")).toBeInTheDocument();
    expect(await screen.findByText("Queso extra")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^(Editar|Publicar|Nuevo)/ }),
    ).not.toBeInTheDocument();
  });

  it("names the parameters the owner still owes", async () => {
    renderWithProviders(<Costing />);

    expect(await screen.findByText(/Faltan parámetros/)).toBeInTheDocument();
    expect(screen.getByText("Falta")).toBeInTheDocument();
  });

  it("invites a first product when there are none", async () => {
    serve(undefined, []);
    renderWithProviders(<Costing />);

    expect(await screen.findByText(/Todavía no hay productos de venta/)).toBeInTheDocument();
  });

  it("searches products on the server, whatever page they are on", async () => {
    const asked: (string | null)[] = [];
    server.use(
      http.get(`${COSTING}/products/`, ({ request }) => {
        const search = new URL(request.url).searchParams.get("search");
        asked.push(search);
        return okJson(search ? [] : [margherita], one);
      }),
    );
    renderWithProviders(<Costing />);
    await userEvent.type(await screen.findByPlaceholderText("Nombre del producto…"), "calzone");

    expect(await screen.findByText("Nada coincide")).toBeInTheDocument();
    expect(asked.at(-1)).toBe("calzone");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = renderWithProviders(<Costing />);
    await screen.findByRole("button", { name: "Editar costos de Margherita" });
    await screen.findByText("Queso extra");

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("adjusting a parameter", () => {
  async function openIva() {
    renderWithProviders(<Costing />);
    await userEvent.click(await screen.findByRole("button", { name: "Editar IVA (%)" }));
    return screen.findByRole("dialog");
  }

  it("lets an admin set another IVA", async () => {
    const dialog = await openIva();
    await userEvent.type(within(dialog).getByLabelText(/^Valor/), "8");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toMatchObject({ key: "iva_percent", source: "custom", value: "8" });
  });

  it("sends a blank to go back to the default", async () => {
    const dialog = await openIva();
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posts[0]?.body).toMatchObject({ source: "custom", value: null }));
  });

  it("refuses an impossible rate and a blank default", async () => {
    const dialog = await openIva();
    await userEvent.type(within(dialog).getByLabelText(/^Valor/), "101");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(within(dialog).getByLabelText(/^Valor/)).toBeInvalid();

    await userEvent.selectOptions(within(dialog).getByLabelText("Origen"), "default");
    await userEvent.clear(within(dialog).getByLabelText(/^Valor/));
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(within(dialog).getByLabelText(/^Valor/)).toBeInvalid();
    expect(posts).toHaveLength(0);
  });
});

describe("editing a product", () => {
  async function openProduct() {
    renderWithProviders(<Costing />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar costos de Margherita" }),
    );
    return screen.findByRole("dialog");
  }

  it("shows the server's breakdown and saves every line", async () => {
    const dialog = await openProduct();
    expect(await within(dialog).findByText("$8.1175")).toBeInTheDocument();

    const minutes = within(dialog).getByLabelText(/^Minutos de cocina/);
    await userEvent.clear(minutes);
    await userEvent.type(minutes, "45");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.url).toBe("PATCH /api/v1/costing/products/5/");
    expect(posts[0]?.body).toMatchObject({ labor_minutes: 45 });
    expect(posts[0]?.body.cost_lines).toHaveLength(2);
  });

  it("does not save, or preview, a wrong field", async () => {
    const dialog = await openProduct();
    const batch = within(dialog).getByLabelText(/^Piezas por tanda/);
    await userEvent.clear(batch);
    await userEvent.type(batch, "0");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(batch).toBeInvalid();
    expect(within(dialog).getByText(/Corrige los campos/)).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it("adds and removes costs, and creates a new kind of expense on the way", async () => {
    const dialog = await openProduct();
    await userEvent.click(within(dialog).getByRole("button", { name: "Quitar costo 1" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Agregar gasto" }));
    const added = within(dialog).getByRole("group", { name: "Costo 2: otro gasto" });

    await userEvent.click(within(added).getByRole("button", { name: "Nuevo tipo de gasto" }));
    const nested = await screen.findByRole("dialog", { name: "Nuevo tipo de gasto" });
    await userEvent.type(within(nested).getByLabelText(/^Nombre/), "renta");
    await userEvent.click(within(nested).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(posts).toEqual([
        { url: "POST /api/v1/costing/expense-types/", body: { name: "Renta" } },
      ]),
    );
  });

  it("takes an ingredient at its current cost, in kilos", async () => {
    server.use(http.get(API.ingredients, () => okJson([makeIngredient()], one)));
    const dialog = await openProduct();
    await userEvent.click(within(dialog).getByRole("button", { name: "Agregar ingrediente" }));
    const line = within(dialog).getByRole("group", { name: "Costo 3: base" });

    await userEvent.click(within(line).getByRole("combobox", { name: /^Ingrediente/ }));
    await userEvent.click(await within(line).findByRole("option", { name: "Harina 000" }));
    await userEvent.type(within(line).getByLabelText(/^Cantidad/), "0.3");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect((posts[0]?.body.cost_lines as unknown[])[2]).toMatchObject({
      ingredient: 1,
      qty: "0.3",
      entry_unit: "kg",
    });
  });
});

describe("sizes and extras", () => {
  it("saves what an extra adds to the cost", async () => {
    renderWithProviders(<Costing />);
    await userEvent.click(await screen.findByRole("button", { name: "Editar Queso extra" }));
    const dialog = await screen.findByRole("dialog");
    const cost = within(dialog).getByLabelText(/^Suma al costo/);
    await userEvent.clear(cost);
    await userEvent.type(cost, "9.5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posts[0]?.body).toMatchObject({ cost: "9.5", price: "25.00" }));
  });
});
