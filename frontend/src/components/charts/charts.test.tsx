import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithProviders } from "@/test/renderWithProviders";

import { BarChart } from "./BarChart";
import { DonutChart } from "./DonutChart";

const BARS = [
  { label: "lun", value: 50, display: "$50.00" },
  { label: "mar", value: 100, display: "$100.00" },
];

describe("the charts", () => {
  it("draws one column per figure, marks the peak and gives the table", () => {
    const { container } = renderWithProviders(
      <BarChart bars={BARS} caption="Ventas" categoryHeader="Día" valueHeader="Venta" />,
    );

    const rects = container.querySelectorAll("rect");
    expect([...rects].map((r) => r.getAttribute("height"))).toEqual(["50%", "100%"]);
    expect(rects[1]).toHaveClass("peak");
    const table = screen.getByRole("table", { name: "Ventas", hidden: true });
    expect(within(table).getByText("$100.00")).toHaveAttribute("data-label", "Venta");
  });

  it("names every slice in the legend, with no inline style", () => {
    const { container } = renderWithProviders(
      <DonutChart caption="Pagos" slices={[{ label: "Tarjeta", value: 3, display: "100%" }]} />,
    );

    expect(screen.getByText("Tarjeta")).toBeInTheDocument();
    expect(container.querySelector("circle")).toHaveClass("slice-1");
    expect(container.querySelector("figure [style]")).toBeNull();
  });
});
