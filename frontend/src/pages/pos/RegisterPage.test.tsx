/**
 * The register, as an operator uses it.
 *
 * The arithmetic is pinned in `cart.test.ts`; this is the screen: that a
 * product is configured and billed, that the ticket's own fields are required
 * before a charge, that cash must cover the total, and that what is sent is what
 * the customer was told.
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { deviceId } from "@/lib/identity";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, failJson, makeMe, makeMenu, makeOrder, okJson, server } from "@/test/server";

import { RegisterPage } from "./RegisterPage";

function signIn(...codes: string[]) {
  const permissions = codes.map((code) => `sales.${code}`);
  server.use(http.get(API.me, () => okJson(makeMe({ permissions }))));
}

beforeEach(() => signIn("view_menu", "create_order", "apply_discount"));

/** Opens the options dialog for a product and adds it with its defaults. */
async function addProduct(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Agregar a la comanda" }));
}

/** Picks a table, so a dine-in ticket can be charged. */
async function chooseTable(value = "7") {
  await userEvent.selectOptions(await screen.findByLabelText("Mesa"), value);
}

describe("the register", () => {
  it("starts with an empty ticket, a hint, and nothing to charge", async () => {
    renderWithProviders(<RegisterPage />);

    expect(
      await screen.findByText("Elige un producto para empezar la comanda."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cobrar/ })).toBeDisabled();
  });

  it("opens the options dialog when a product is tapped, not before", async () => {
    renderWithProviders(<RegisterPage />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: /^Margherita/ }));

    expect(await screen.findByRole("dialog", { name: "Margherita" })).toBeInTheDocument();
  });

  it("adds a configured product to the ticket with its size and extras", async () => {
    renderWithProviders(<RegisterPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Margherita/ }));
    const dialog = await screen.findByRole("dialog");

    await userEvent.click(within(dialog).getByRole("button", { name: /Grande/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: /Queso extra/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Agregar a la comanda" }));

    // 149 + 60 (grande) + 25 (queso extra) = 234.00
    const lines = document.querySelector(".lines") as HTMLElement;
    expect(within(lines).getByText("Margherita")).toBeInTheDocument();
    expect(within(lines).getByText(/Grande · Queso extra/)).toBeInTheDocument();
    expect(within(lines).getByText(/1 × \$234\.00/)).toBeInTheDocument();
  });

  it("merges the same product with the same options into one line", async () => {
    renderWithProviders(<RegisterPage />);
    await chooseTable();
    await addProduct("Margherita");
    await addProduct("Margherita");

    const lines = document.querySelector(".lines") as HTMLElement;
    expect(within(lines).getAllByText("Margherita")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Cobrar · 2 art\./ })).toBeEnabled();
  });

  it("takes a line off when its quantity drops to zero", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");

    // The options dialog has its own "one less"; let it finish leaving.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Quitar uno de Margherita" }));

    expect(
      await screen.findByText("Elige un producto para empezar la comanda."),
    ).toBeInTheDocument();
  });

  it("removes a line outright with its delete control", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Diavola");

    await userEvent.click(screen.getByRole("button", { name: "Quitar Diavola de la comanda" }));

    expect(
      await screen.findByText("Elige un producto para empezar la comanda."),
    ).toBeInTheDocument();
  });

  it("refuses a dine-in charge until a table is chosen, and says why", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");

    expect(screen.getByRole("button", { name: /Cobrar/ })).toBeDisabled();
    await chooseTable();
    expect(screen.getByRole("button", { name: /Cobrar/ })).toBeEnabled();
  });

  it("requires an address for delivery, and names the missing field", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");
    await userEvent.click(screen.getByRole("button", { name: "A domicilio" }));

    expect(screen.getByText("Escribe la dirección de entrega")).toBeInTheDocument();
    expect(screen.getByText("Falta la dirección de entrega.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cobrar/ })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Dirección de entrega"), "Av. Juárez 120");
    expect(screen.getByRole("button", { name: /Cobrar/ })).toBeEnabled();
  });

  it("caps the discount at 30% and says so", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");

    await userEvent.type(await screen.findByLabelText("Descuento"), "45");

    expect(screen.getByText("El descuento máximo es 30%.")).toBeInTheDocument();
  });

  it("adds a tip on the discounted subtotal", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");
    await chooseTable();

    await userEvent.click(screen.getByRole("button", { name: "10%" }));

    // tip 10% of 149.00 before IVA (128.45) = 12.85
    expect(screen.getByRole("group", { name: "Propina" })).toHaveTextContent("$12.85");
  });
});

describe("taking payment", () => {
  async function openPayment() {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");
    await chooseTable();
    await userEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    return screen.findByRole("dialog", { name: "Cobrar la comanda" });
  }

  it("works out the change from the amount tendered", async () => {
    const dialog = await openPayment();

    await userEvent.type(within(dialog).getByLabelText("Con cuánto paga"), "200");

    // total 149.00; change 51.00
    expect(within(dialog).getByText("$51.00")).toBeInTheDocument();
  });

  it("says how short the customer is, and will not take the cash", async () => {
    const dialog = await openPayment();

    await userEvent.type(within(dialog).getByLabelText("Con cuánto paga"), "100");

    expect(within(dialog).getByText("Faltan $49.00")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirmar cobro" })).toBeDisabled();
  });

  it("refuses a tendered amount that is not money, rather than accepting it", async () => {
    const dialog = await openPayment();

    await userEvent.type(within(dialog).getByLabelText("Con cuánto paga"), "12.345");

    expect(
      within(dialog).getByText("Escribe un monto mayor que cero, con hasta 2 decimales."),
    ).toBeInTheDocument();
  });

  it("treats a blank amount as exact rather than as a shortfall", async () => {
    const dialog = await openPayment();

    expect(within(dialog).queryByText(/Faltan/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirmar cobro" })).toBeEnabled();
  });

  it("registers the ticket once, at the total shown, and clears it", async () => {
    const sent: { key: string | null; body: unknown }[] = [];
    server.use(
      http.post(API.orders, async ({ request }) => {
        sent.push({ key: request.headers.get("Idempotency-Key"), body: await request.json() });
        return okJson(makeOrder());
      }),
    );
    const dialog = await openPayment();

    await userEvent.click(within(dialog).getByRole("button", { name: "Transferencia" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirmar cobro" }));

    expect(await screen.findByText("Comanda T1-00012 registrada.")).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[0]?.body).toMatchObject({
      id: sent[0]?.key,
      device_id: deviceId(),
      lines: [{ id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string }],
    });
    expect(sent[0]?.body).toMatchObject({
      order_type: "table",
      table: "7",
      payment_method: "transfer",
      discount_percent: 0,
      expected_total: "149.00",
      lines: [{ product: 1, options: [1], quantity: 1 }],
    });
    expect(screen.getByLabelText("Mesa")).toHaveValue("");
    expect(screen.getByText("Elige un producto para empezar la comanda.")).toBeInTheDocument();
  });

  it("reuses the ticket's key after a lost answer, so it cannot sell twice", async () => {
    const keys: (string | null)[] = [];
    const bodies: unknown[] = [];
    server.use(
      http.post(API.orders, async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        bodies.push(await request.json());
        return keys.length === 1
          ? HttpResponse.error()
          : failJson(409, "idempotency_key_reused", "x");
      }),
    );
    const dialog = await openPayment();
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirmar cobro" }));
    await within(dialog).findByRole("alert");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: /^Cobrar/ }));
    const again = await screen.findByRole("dialog");
    await userEvent.click(within(again).getByRole("button", { name: "Confirmar cobro" }));

    expect(await within(again).findByText(/ya quedó registrada/)).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(bodies[0]).toEqual(bodies[1]);
  });

  it("keeps the ticket and reprices it when the server refuses the total", async () => {
    const dialog = await openPayment();
    const [first, ...others] = makeMenu().products;
    server.use(
      http.post(API.orders, () => failJson(409, "conflict", "Los precios cambiaron.")),
      http.get(API.menu, () =>
        okJson(makeMenu({ products: [{ ...first!, price: "169.00" }, ...others] })),
      ),
    );

    await userEvent.click(within(dialog).getByRole("button", { name: "Confirmar cobro" }));

    expect(await within(dialog).findByText("Los precios cambiaron.")).toBeInTheDocument();
    expect(await within(dialog).findByText("$169.00")).toBeInTheDocument();
  });
});

describe("what the server decides", () => {
  it("shows the IVA the menu carries", async () => {
    server.use(http.get(API.menu, () => okJson(makeMenu({ iva_percent: "8.00" }))));
    renderWithProviders(<RegisterPage />);

    expect(await screen.findByText("IVA incluido (8%)")).toBeInTheDocument();
  });

  it("offers no discount to someone who may not give one", async () => {
    signIn("view_menu", "create_order");
    renderWithProviders(<RegisterPage />);
    await screen.findByRole("button", { name: /^Margherita/ });

    expect(screen.queryByLabelText("Descuento")).not.toBeInTheDocument();
  });

  it("says so when nothing has a published price", async () => {
    server.use(http.get(API.menu, () => okJson(makeMenu({ products: [] }))));
    renderWithProviders(<RegisterPage />);

    expect(await screen.findByText("Todavía no hay nada a la venta")).toBeInTheDocument();
  });

  it("offers sizes and extras only where the product has them", async () => {
    renderWithProviders(<RegisterPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Bebidas" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Agua mineral/ }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).queryByText("Tamaño")).not.toBeInTheDocument();
    expect(within(dialog).getByText("$30.00")).toBeInTheDocument();
  });
});

describe("accessibility", () => {
  it("has no detectable violations on the register", async () => {
    const { container } = renderWithProviders(<RegisterPage />);
    await screen.findByRole("button", { name: /^Margherita/ });

    expect(await axe(container)).toHaveNoViolations();
  });

  it("marks the chosen order type and category as pressed", async () => {
    renderWithProviders(<RegisterPage />);

    expect(await screen.findByRole("button", { name: "Mesa" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Pizzas" })).toHaveAttribute("aria-pressed", "true");
  });
});
