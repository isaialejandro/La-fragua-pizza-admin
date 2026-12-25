import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";
import { API, makeMe, makeOrder, okJson, server } from "@/test/server";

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

function serve(permissions: string[], cost: typeof breakdown | null = breakdown) {
  const asked = vi.fn();
  server.use(
    http.get(API.me, () => okJson(makeMe({ permissions }))),
    http.get(API.orders, () => okJson([makeOrder()], { total: 1, page: 1, pages: 1 })),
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
  const view = renderWithProviders(<OrdersPage />);
  await userEvent.click(await screen.findByRole("button", { name: "Ver la comanda C-00012" }));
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
    renderWithProviders(<OrdersPage />);

    expect(await screen.findByText("Todavía no hay comandas")).toBeInTheDocument();
  });
});
