import { useState } from "react";

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import type { Order } from "@/api/sales";
import { ORDER_LIST } from "@/lib/listSpecs";
import { toListView } from "@/lib/listState";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, failJson, makeMe, makeOrder, okJson, server } from "@/test/server";

import { OrdersPage } from "./OrdersPage";

const breakdown = {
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

/** Holds the list state the route keeps in the URL. */
function Orders() {
  const [view, setView] = useState(() => toListView({}, ORDER_LIST));
  return (
    <OrdersPage view={view} onViewChange={(change) => setView((was) => ({ ...was, ...change }))} />
  );
}

const voided: Order = makeOrder({
  void: {
    reason: "Se cobró dos veces",
    business_date: "2026-12-24",
    voided_at: "2026-12-24T21:00:00Z",
    voided_by_name: "Ana Ruiz",
  },
});

function serve(
  permissions: string[],
  cost: typeof breakdown | null = breakdown,
  order: Order = makeOrder(),
) {
  const asked = vi.fn();
  server.use(
    http.get(API.me, () => okJson(makeMe({ permissions }))),
    http.get(API.orders, () => okJson([order], { total: 1, page: 1, pages: 1 })),
    http.get("/api/v1/orders/:id/costs/", () => {
      asked();
      return okJson({
        lines: [{ name: "Margherita", quantity: 1, unit_price: "169.00", breakdown: cost }],
      });
    }),
  );
  return asked;
}

async function open() {
  const view = renderWithProviders(<Orders />);
  await userEvent.click(await screen.findByRole("button", { name: "Ver la comanda T1-00012" }));
  return { ...view, dialog: await screen.findByRole("dialog") };
}

describe("registered orders", () => {
  it("shows whoever takes orders the price and IVA, and never asks for costs", async () => {
    const asked = serve(["sales.create_order"]);
    const { dialog } = await open();

    expect(within(dialog).getByText("IVA incluido (16%)")).toBeInTheDocument();
    expect(within(dialog).getByText("$23.31")).toBeInTheDocument();
    expect(within(dialog).queryByText("Mano de obra")).not.toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });

  it("shows an admin the frozen breakdown of each line", async () => {
    serve(["sales.create_order", "sales.view_costing"]);
    const { dialog, container } = await open();

    expect(await within(dialog).findByText("$8.1175")).toBeInTheDocument();
    expect(within(dialog).getByText("Importes adicionales")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("says so when an order was sold without costs", async () => {
    serve(["sales.create_order", "sales.view_costing"], null);
    const { dialog } = await open();

    expect(await within(dialog).findByText(/Se vendió sin costeo/)).toBeInTheDocument();
  });

  it("says so when there are none", async () => {
    server.use(http.get(API.orders, () => okJson([], { total: 0, page: 1, pages: 1 })));
    renderWithProviders(<Orders />);

    expect(await screen.findByText("Todavía no hay comandas")).toBeInTheDocument();
  });

  it("shows what each line came to, not the price of one", async () => {
    const [line] = makeOrder().lines;
    serve(
      ["sales.create_order"],
      null,
      makeOrder({ lines: [{ ...line!, name: "Agua", unit_price: "27.00", quantity: 2 }] }),
    );
    const { dialog } = await open();

    expect(within(dialog).getByText("2 × Agua").parentElement).toHaveTextContent("$54.00");
  });

  it("asks the server to search, filter and sort", async () => {
    const asked: URLSearchParams[] = [];
    server.use(
      http.get(API.orders, ({ request }) => {
        const params = new URL(request.url).searchParams;
        asked.push(params);
        return params.has("filter")
          ? okJson([], { total: 0, page: 1, pages: 1 })
          : okJson([makeOrder()], { total: 1, page: 1, pages: 1 });
      }),
    );
    renderWithProviders(<Orders />);
    await userEvent.type(await screen.findByPlaceholderText("Folio o cliente…"), "T1-0");
    await waitFor(() => expect(asked.at(-1)?.get("search")).toBe("T1-0"));

    await userEvent.click(await screen.findByRole("button", { name: /Ordenar por Total/ }));
    await waitFor(() => expect(asked.at(-1)?.get("ordering")).toBe("total"));

    await userEvent.click(screen.getByRole("button", { name: "Agregar filtro" }));
    await userEvent.selectOptions(screen.getByLabelText("Campo"), "voided");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(await screen.findByText("Nada coincide")).toBeInTheDocument();
    expect(asked.at(-1)?.get("filter")).toBe("voided:is:true");
  });
});

describe("voiding", () => {
  async function ask() {
    const { dialog } = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: "Anular" }));
    return screen.findByRole("dialog", { name: "Anular la comanda T1-00012" });
  }

  it("needs a reason, and sends it once", async () => {
    serve(["sales.create_order", "sales.void_ticket"]);
    const sent: { url: string; key: string | null; body: unknown }[] = [];
    server.use(
      http.post("/api/v1/orders/:id/void/", async ({ request, params }) => {
        sent.push({
          url: String(params.id),
          key: request.headers.get("Idempotency-Key"),
          body: await request.json(),
        });
        return okJson(voided);
      }),
    );
    const dialog = await ask();
    const confirm = within(dialog).getByRole("button", { name: "Confirmar" });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText(/^Motivo/), "Se cobró dos veces");
    await userEvent.click(confirm);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent).toEqual([
      {
        url: makeOrder().id,
        key: expect.stringMatching(/^[0-9a-f]{32}$/) as string,
        body: { note: "Se cobró dos veces" },
      },
    ]);
  });

  it("shows why the server refused", async () => {
    serve(["sales.create_order", "sales.void_ticket"]);
    server.use(
      http.post("/api/v1/orders/:id/void/", () =>
        failJson(409, "conflict", "Esta comanda ya está anulada."),
      ),
    );
    const dialog = await ask();
    await userEvent.type(within(dialog).getByLabelText(/^Motivo/), "x");
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    expect(await within(dialog).findByText("Esta comanda ya está anulada.")).toBeInTheDocument();
  });

  it("is not offered to someone who may not", async () => {
    serve(["sales.create_order"]);
    const { dialog } = await open();

    expect(within(dialog).queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });

  it("says who voided it and why, and cannot be repeated", async () => {
    serve(["sales.create_order", "sales.void_ticket"], breakdown, voided);
    const { dialog, container } = await open();

    expect(within(dialog).getByText(/^Anulada por Ana Ruiz .*: Se cobró dos veces$/)).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
    expect(within(dialog).getByText("$23.31")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
