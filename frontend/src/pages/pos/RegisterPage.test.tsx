/**
 * The register, as an operator uses it.
 *
 * The arithmetic itself is pinned in `cart.test.ts`; this is about the screen:
 * that tapping a product bills it, that the quantity controls reach the right
 * line, and -- most importantly -- that charging a ticket never claims to have
 * saved anything while there is no sales backend.
 */

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";

import { RegisterPage } from "./RegisterPage";

/** The ticket panel, which is where every total is read. */
function ticket() {
  return screen.getByText("Comanda").closest("div")?.parentElement as HTMLElement;
}

describe("the register", () => {
  it("starts with an empty ticket and nothing to charge", async () => {
    renderWithProviders(<RegisterPage />);

    expect(await screen.findByText("Toca un producto para empezar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cobrar/ })).toBeDisabled();
  });

  it("bills a product when it is tapped", async () => {
    renderWithProviders(<RegisterPage />);

    await userEvent.click(await screen.findByRole("button", { name: /^Margherita/ }));

    expect(within(ticket()).getByText("Margherita")).toBeInTheDocument();
    // 149.00 + 16% = 172.84
    expect(within(ticket()).getByText("$172.84")).toBeInTheDocument();
  });

  it("raises the quantity on a second tap rather than adding a row", async () => {
    renderWithProviders(<RegisterPage />);
    const product = await screen.findByRole("button", { name: /^Margherita/ });

    await userEvent.click(product);
    await userEvent.click(product);

    expect(within(ticket()).getAllByText("Margherita")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Cobrar · 2 art." })).toBeInTheDocument();
  });

  it("takes a line off when its quantity drops to zero", async () => {
    renderWithProviders(<RegisterPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Margherita/ }));

    await userEvent.click(screen.getByRole("button", { name: "Quitar uno de Margherita" }));

    expect(await screen.findByText("Toca un producto para empezar.")).toBeInTheDocument();
  });

  it("removes a line outright with its delete control", async () => {
    renderWithProviders(<RegisterPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Diavola/ }));

    await userEvent.click(screen.getByRole("button", { name: "Quitar Diavola de la comanda" }));

    expect(await screen.findByText("Toca un producto para empezar.")).toBeInTheDocument();
  });

  it("empties the whole ticket on demand", async () => {
    renderWithProviders(<RegisterPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Margherita/ }));
    await userEvent.click(await screen.findByRole("button", { name: /^Diavola/ }));

    await userEvent.click(screen.getByRole("button", { name: "Vaciar" }));

    expect(await screen.findByText("Toca un producto para empezar.")).toBeInTheDocument();
  });

  it("switches the grid between menu categories", async () => {
    renderWithProviders(<RegisterPage />);
    expect(await screen.findByRole("button", { name: /^Margherita/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Bebidas" }));

    expect(screen.queryByRole("button", { name: /^Margherita/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Refresco 600 ml/ })).toBeInTheDocument();
  });

  it("will not let a sold-out product onto a ticket", async () => {
    renderWithProviders(<RegisterPage />);

    expect(await screen.findByRole("button", { name: /^Vegetariana/ })).toBeDisabled();
  });
});

describe("taking payment", () => {
  async function openPayment() {
    renderWithProviders(<RegisterPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Margherita/ }));
    await userEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    return screen.findByRole("dialog", { name: "Cobrar la comanda" });
  }

  it("works out the change from the amount tendered", async () => {
    const dialog = await openPayment();

    await userEvent.type(within(dialog).getByLabelText("Con cuánto paga"), "200");

    // 200.00 - 172.84
    expect(within(dialog).getByText("Cambio")).toBeInTheDocument();
    expect(within(dialog).getByText("$27.16")).toBeInTheDocument();
  });

  it("says how short the customer is, and will not take the cash", async () => {
    const dialog = await openPayment();

    await userEvent.type(within(dialog).getByLabelText("Con cuánto paga"), "100");

    expect(within(dialog).getByText("Falta")).toBeInTheDocument();
    expect(within(dialog).getByText("$72.84")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Efectivo" })).toBeDisabled();
    // A card does not have to cover a stated amount, so it stays available.
    expect(within(dialog).getByRole("button", { name: "Tarjeta" })).toBeEnabled();
  });

  it("treats a blank amount as exact rather than as a shortfall", async () => {
    const dialog = await openPayment();

    expect(within(dialog).queryByText("Falta")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Efectivo" })).toBeEnabled();
  });

  it("says plainly that nothing was saved, and clears the ticket", async () => {
    /** The whole point of the preview badge: a till that silently loses a sale
     * is worse than one that cannot take it. */
    const dialog = await openPayment();

    await userEvent.click(within(dialog).getByRole("button", { name: "Tarjeta" }));

    expect(await screen.findByText("Nada se guardó")).toBeInTheDocument();
    expect(screen.getByText(/no quedó guardada/)).toBeInTheDocument();
    expect(screen.getByText("Toca un producto para empezar.")).toBeInTheDocument();
  });
});

describe("accessibility", () => {
  it("has no detectable violations", async () => {
    const { container } = renderWithProviders(<RegisterPage />);
    await screen.findByRole("button", { name: /^Margherita/ });

    expect(await axe(container)).toHaveNoViolations();
  });

  it("marks the chosen category as pressed", async () => {
    renderWithProviders(<RegisterPage />);

    expect(await screen.findByRole("button", { name: "Pizzas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Pastas" })).toHaveAttribute("aria-pressed", "false");
  });
});
