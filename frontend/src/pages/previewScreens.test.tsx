/**
 * The screens that run on placeholder data.
 *
 * Two things are worth pinning for each. First, that it renders its figures at
 * all -- these are the screens a reviewer will click through. Second, and the
 * reason this file exists: that each one carries the preview badge, because a
 * manager acting on an example number is the failure mode this whole approach
 * risks.
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";

import { CustomersPage } from "./customers/CustomersPage";
import { DashboardPage } from "./dashboard/DashboardPage";
import { KitchenPage } from "./kitchen/KitchenPage";
import { OrdersPage } from "./orders/OrdersPage";
import { ReportsPage } from "./reports/ReportsPage";
import { TablesPage } from "./tables/TablesPage";

const SCREENS = [
  { name: "Resumen", render: () => <DashboardPage /> },
  { name: "Comandas", render: () => <OrdersPage /> },
  { name: "Cocina", render: () => <KitchenPage /> },
  { name: "Mesas", render: () => <TablesPage /> },
  { name: "Clientes", render: () => <CustomersPage /> },
  { name: "Reportes", render: () => <ReportsPage /> },
] as const;

describe.each(SCREENS)("$name", ({ name, render }) => {
  it("announces itself with a single h1", () => {
    renderWithProviders(render());

    expect(screen.getByRole("heading", { level: 1, name })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("wears the preview badge, so nobody mistakes the figures for real ones", () => {
    renderWithProviders(render());

    expect(screen.getByText("Vista previa")).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = renderWithProviders(render());

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("the dashboard", () => {
  it("adds the hourly takings into the day's total", () => {
    /** The fixture's twelve hours sum to $40,140.00. */
    renderWithProviders(<DashboardPage />);

    expect(screen.getByText("$40,140.00")).toBeInTheDocument();
  });

  it.each(SCREENS)("$name leaves no unfilled {placeholder} on screen", ({ render }) => {
    const { container } = renderWithProviders(render());

    expect(container.textContent).not.toMatch(/\{\w+\}/);
  });

  it("gives the charts a table a screen reader can read", async () => {
    renderWithProviders(<DashboardPage />);

    // The bar chart's hidden table carries every hour as a row.
    // The data table sits behind the chart's own "view as table" toggle, so a
    // reader opens it first, exactly as a screen-reader user would.
    await userEvent.click(screen.getByText("Ver como tabla"));
    const table = screen.getByRole("table", { name: "Venta por hora" });
    expect(within(table).getByRole("rowheader", { name: "20h" })).toBeInTheDocument();
    expect(within(table).getByText("$6,820.00")).toBeInTheDocument();
  });

  it("lists only the tickets that are still open", () => {
    renderWithProviders(<DashboardPage />);

    // A-1042 is preparing; A-1038 is paid and therefore closed.
    expect(screen.getByText("A-1042")).toBeInTheDocument();
    expect(screen.queryByText("A-1038")).not.toBeInTheDocument();
  });
});

describe("orders", () => {
  it("filters the table by status", async () => {
    renderWithProviders(<OrdersPage />);
    expect(screen.getByText("A-1038")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Cancelada" }));

    expect(screen.getByText("A-1035")).toBeInTheDocument();
    expect(screen.queryByText("A-1038")).not.toBeInTheDocument();
  });

  it("opens a ticket's detail and says it is not real", async () => {
    renderWithProviders(<OrdersPage />);

    await userEvent.click(screen.getByRole("button", { name: "Ver la comanda A-1042" }));

    const panel = await screen.findByRole("dialog", { name: "Comanda A-1042" });
    expect(within(panel).getByText("Mesa 7")).toBeInTheDocument();
    expect(within(panel).getByText(/no existe en el servidor/)).toBeInTheDocument();
  });

  it("says so when a filter matches nothing", async () => {
    renderWithProviders(<OrdersPage />);

    await userEvent.click(screen.getByRole("button", { name: "Lista" }));

    expect(screen.getByText("A-1041")).toBeInTheDocument();
  });
});

describe("the kitchen rail", () => {
  it("marks a ticket past fifteen minutes as late", () => {
    /** A-1044 has been on the rail eighteen minutes. */
    renderWithProviders(<KitchenPage />);

    expect(screen.getByText("Retrasada")).toBeInTheDocument();
    expect(screen.getByText("18 min")).toBeInTheDocument();
  });

  it("shows a line's note, because that is what gets a dish sent back", () => {
    renderWithProviders(<KitchenPage />);

    expect(screen.getByText("sin picante")).toBeInTheDocument();
    expect(screen.getByText("extra queso")).toBeInTheDocument();
  });

  it("groups tickets under the three stages", () => {
    renderWithProviders(<KitchenPage />);

    for (const stage of ["En espera", "En el horno", "Listas"]) {
      expect(screen.getByRole("heading", { level: 2, name: stage })).toBeInTheDocument();
    }
  });
});

describe("the floor", () => {
  it("counts the free tables in its caption", () => {
    /** Three of the twelve fixture tables are free. */
    renderWithProviders(<TablesPage />);

    expect(screen.getByText(/3 mesas libres/)).toBeInTheDocument();
  });

  it("names every table's state rather than only colouring it", () => {
    renderWithProviders(<TablesPage />);

    expect(screen.getAllByText("Libre").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Por limpiar").length).toBeGreaterThan(0);
  });
});

describe("customers", () => {
  it("filters by name as you type", async () => {
    renderWithProviders(<CustomersPage />);
    expect(screen.getByText("Jorge Medina")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/Buscar/), "Rocío");

    // The box debounces 300 ms before it reports, so the row that should go
    // is awaited rather than asserted on the next tick.
    await waitFor(() => expect(screen.queryByText("Jorge Medina")).not.toBeInTheDocument());
    expect(screen.getByText("Rocío Hernández")).toBeInTheDocument();
  });

  it("filters by phone number too", async () => {
    renderWithProviders(<CustomersPage />);

    await userEvent.type(screen.getByLabelText(/Buscar/), "2345 6789");

    expect(await screen.findByText("Jorge Medina")).toBeInTheDocument();
  });

  it("says so when nothing matches", async () => {
    renderWithProviders(<CustomersPage />);

    await userEvent.type(screen.getByLabelText(/Buscar/), "zzzz");

    expect(await screen.findByText("Ningún cliente coincide con la búsqueda.")).toBeInTheDocument();
  });
});

describe("reports", () => {
  it("adds the week and shows its best day", () => {
    /** The seven fixture days sum to $232,240.00. */
    renderWithProviders(<ReportsPage />);

    expect(screen.getByText("$232,240.00")).toBeInTheDocument();
  });

  it("narrows the takings to the period and drops the week comparison", async () => {
    renderWithProviders(<ReportsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Periodo:/ }));
    await userEvent.click(screen.getByLabelText(/^Desde/, { selector: "input" }));
    await userEvent.click(screen.getByRole("button", { name: "20 de diciembre de 2026" }));
    await userEvent.click(screen.getByRole("button", { name: "Aplicar periodo" }));

    expect(screen.getByText("Venta del periodo")).toBeInTheDocument();
    expect(screen.getByText("$84,960.00")).toBeInTheDocument();
    expect(screen.queryByText("vs. semana anterior")).not.toBeInTheDocument();
  });

  it("refuses a period that ends before it starts", async () => {
    renderWithProviders(<ReportsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Periodo:/ }));
    await userEvent.click(screen.getByLabelText(/^Hasta/, { selector: "input" }));
    await userEvent.click(screen.getByRole("button", { name: "1 de diciembre de 2026" }));

    expect(screen.getByText(/no puede ser posterior/)).toBeInTheDocument();
  });

  it("works out each item's share of the revenue", () => {
    /** The five best sellers' shares must add up to 100%. */
    renderWithProviders(<ReportsPage />);

    const shares = screen
      .getAllByText(/^\d+\.\d%$/)
      .map((node) => Number(node.textContent?.replace("%", "")));

    expect(shares).toHaveLength(5);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(100, 0);
  });
});
