/**
 * The register, as an operator uses it.
 *
 * The arithmetic is pinned in `cart.test.ts`; this is the screen: that a
 * product is configured and billed, that the ticket's own fields are required
 * before a charge, that cash must cover the total, and -- most importantly --
 * that charging never claims a sale was saved while there is no backend.
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";

import { RegisterPage } from "./RegisterPage";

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

    await userEvent.type(screen.getByLabelText("Descuento"), "45");

    expect(screen.getByText("El descuento máximo es 30%.")).toBeInTheDocument();
  });

  it("adds a tip on the discounted subtotal", async () => {
    renderWithProviders(<RegisterPage />);
    await addProduct("Margherita");
    await chooseTable();

    await userEvent.click(screen.getByRole("button", { name: "10%" }));

    // tip 10% of 149.00 = 14.90
    expect(screen.getByRole("group", { name: "Propina" })).toHaveTextContent("$14.90");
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

    // total 172.84; change 27.16
    expect(within(dialog).getByText("$27.16")).toBeInTheDocument();
  });

  it("says how short the customer is, and will not take the cash", async () => {
    const dialog = await openPayment();

    await userEvent.type(within(dialog).getByLabelText("Con cuánto paga"), "100");

    expect(within(dialog).getByText("Faltan $72.84")).toBeInTheDocument();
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

  it("says plainly that nothing was saved, and clears the ticket", async () => {
    const dialog = await openPayment();

    await userEvent.click(within(dialog).getByRole("button", { name: "Transferencia" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirmar cobro" }));

    expect(await screen.findByText(/Nada se guardó/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{\w+\}/);
    expect(screen.getByText("IVA (16%)")).toBeInTheDocument();
    expect(screen.getByText("Elige un producto para empezar la comanda.")).toBeInTheDocument();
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
