import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/renderWithProviders";

import { ColumnChooser } from "./ColumnChooser";
import { FilterBar, type FilterField } from "./FilterBar";

const FIELDS: FilterField[] = [
  { field: "name", label: "Nombre", kind: "text" },
  {
    field: "brand",
    label: "Marca",
    kind: "record",
    options: [
      { value: "1", label: "Caputo" },
      { value: "2", label: "Mutti" },
    ],
  },
  { field: "active", label: "Activo", kind: "boolean" },
  { field: "stock", label: "Existencia", kind: "quantity" },
  { field: "updated", label: "Modificado", kind: "date" },
];

function setup(initial: string[] = []) {
  const changed = vi.fn();
  function Bar() {
    const [filters, setFilters] = useState(initial);
    return (
      <FilterBar
        fields={FIELDS}
        filters={filters}
        onChange={(next) => {
          changed(next);
          setFilters(next);
        }}
      />
    );
  }
  renderWithProviders(<Bar />);
  return { changed, user: userEvent.setup() };
}

const click = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  user.click(screen.getByRole("button", { name }));

describe("the filter bar", () => {
  it("writes a text filter and says it in words", async () => {
    const { changed, user } = setup();

    await click(user, "Agregar filtro");
    await user.type(screen.getByLabelText("Valor"), "pan");
    await click(user, "Aplicar");

    expect(changed).toHaveBeenLastCalledWith(["name:contains:pan"]);
    expect(screen.getByText("Nombre: contiene pan")).toBeInTheDocument();
  });

  it("offers records by name and sends their ids", async () => {
    const { changed, user } = setup();

    await click(user, "Agregar filtro");
    await user.selectOptions(screen.getByLabelText("Campo"), "brand");
    await user.selectOptions(screen.getByLabelText("Condición"), "not_in");
    await user.click(screen.getByLabelText("Caputo"));
    await user.click(screen.getByLabelText("Mutti"));
    await click(user, "Aplicar");

    expect(changed).toHaveBeenLastCalledWith(["brand:not_in:1,2"]);
    expect(screen.getByText("Marca: no es ninguno de Caputo, Mutti")).toBeInTheDocument();
  });

  it("refuses an amount that is not a number, then takes an open range", async () => {
    const { changed, user } = setup();

    await click(user, "Agregar filtro");
    await user.selectOptions(screen.getByLabelText("Campo"), "stock");
    await user.type(screen.getByLabelText("Desde"), "mucho");
    await click(user, "Aplicar");
    expect(screen.getByRole("alert")).toHaveTextContent(/Escribe un número/);
    expect(changed).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Desde"));
    await user.type(screen.getByLabelText("Desde"), "1.5");
    await click(user, "Aplicar");
    expect(changed).toHaveBeenLastCalledWith(["stock:range:1.5,"]);
    expect(screen.getByText("Existencia: desde 1.5")).toBeInTheDocument();
  });

  it("offers periods for a date and yes or no for a switch", async () => {
    const { changed, user } = setup();

    await click(user, "Agregar filtro");
    await user.selectOptions(screen.getByLabelText("Campo"), "updated");
    await user.selectOptions(screen.getByLabelText("Valor"), "this_month");
    await click(user, "Aplicar");
    await click(user, "Agregar filtro");
    await user.selectOptions(screen.getByLabelText("Campo"), "active");
    await user.selectOptions(screen.getByLabelText("Valor"), "false");
    await click(user, "Aplicar");

    expect(changed).toHaveBeenLastCalledWith(["updated:preset:this_month", "active:is:false"]);
  });

  it("changes a filter in place and removes one", async () => {
    const { changed, user } = setup([
      "name:eq:Pan",
      "stock:range:1,2",
      "updated:range:,2026-01-31",
    ]);

    await click(user, "Cambiar filtro: Existencia: de 1 a 2");
    await user.clear(screen.getByLabelText("Hasta"));
    await click(user, "Aplicar");
    expect(changed).toHaveBeenLastCalledWith([
      "name:eq:Pan",
      "stock:range:1,",
      "updated:range:,2026-01-31",
    ]);

    await click(user, /^Quitar filtro: Nombre/);
    expect(changed).toHaveBeenLastCalledWith(["stock:range:1,", "updated:range:,2026-01-31"]);
  });
});

describe("the column chooser", () => {
  it("hides, moves and resets columns", async () => {
    const onChange = vi.fn();
    const onReset = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <ColumnChooser
        columns={[
          { key: "a", label: "Uno" },
          { key: "b", label: "Dos" },
          { key: "c", label: "Tres" },
        ]}
        shown={["b", "a"]}
        onChange={onChange}
        onReset={onReset}
      />,
    );
    await user.click(screen.getByText("Columnas"));

    expect(within(screen.getByRole("list")).getAllByRole("checkbox")).toHaveLength(3);
    await user.click(screen.getByLabelText("Tres"));
    expect(onChange).toHaveBeenLastCalledWith(["b", "a", "c"]);
    await user.click(screen.getByLabelText("Dos"));
    expect(onChange).toHaveBeenLastCalledWith(["a"]);
    await click(user, "Subir Uno");
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);

    onChange.mockClear();
    await click(user, "Subir Dos");
    expect(onChange).not.toHaveBeenCalled();
    await click(user, "Restablecer columnas");
    expect(onReset).toHaveBeenCalled();
  });
});
