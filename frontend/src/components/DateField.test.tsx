import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { renderWithProviders } from "@/test/renderWithProviders";

import { DateField } from "./DateField";

function Harness({ min, max }: { min?: string; max?: string }) {
  const [value, setValue] = useState("2026-12-15");
  return (
    <>
      <DateField
        label="Desde"
        value={value}
        onChange={setValue}
        {...(min ? { min } : {})}
        {...(max ? { max } : {})}
      />
      <output>{value}</output>
    </>
  );
}

const field = () => screen.getByRole("textbox", { name: "Desde" });

describe("DateField", () => {
  it("shows the date formatted and ignores typing", async () => {
    renderWithProviders(<Harness />);
    await userEvent.type(field(), "2030-01-01", { skipClick: true });

    expect(field()).toHaveValue("15 dic 2026");
    expect(screen.getByRole("status")).toHaveTextContent("2026-12-15");
  });

  it("moves with the keyboard and picks with Enter", async () => {
    renderWithProviders(<Harness />);
    field().focus();
    await userEvent.keyboard("{Enter}{ArrowRight}{ArrowDown}{PageDown}{Enter}");

    expect(screen.getByRole("status")).toHaveTextContent("2027-01-23");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("closes on Escape and on a click outside, keeping the value", async () => {
    renderWithProviders(<Harness />);
    await userEvent.click(field());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(field());
    await userEvent.click(screen.getByRole("status"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2026-12-15");
  });

  it("refuses days after the maximum, and the keys stop there", async () => {
    renderWithProviders(<Harness max="2026-12-16" />);
    await userEvent.click(field());
    expect(screen.getByRole("button", { name: "17 de diciembre de 2026" })).toBeDisabled();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowDown}{Enter}");

    expect(screen.getByRole("status")).toHaveTextContent("2026-12-16");
  });

  it("refuses days before the minimum, changes month and clears", async () => {
    renderWithProviders(<Harness min="2026-12-10" />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir calendario: Desde" }));

    expect(screen.getByRole("button", { name: "9 de diciembre de 2026" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    await userEvent.click(screen.getByRole("button", { name: "Mes anterior" }));
    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));

    expect(field()).toHaveValue("");
  });
});
