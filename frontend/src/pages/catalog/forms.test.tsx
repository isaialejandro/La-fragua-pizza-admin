/**
 * The catalogue's forms, dialog by dialog.
 *
 * Separate from `catalog.test.tsx`, which is about permissions and what
 * travels on the wire. This file is about the forms themselves: what they are
 * seeded with, what they suggest, and what they do with a refusal.
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/renderWithProviders";
import {
  API,
  failJson,
  makeCategory,
  makeIngredient,
  makeMe,
  makePackage,
  okJson,
  server,
} from "@/test/server";

import { CategoriesPage } from "./CategoriesPage";
import { CategoryForm } from "./CategoryForm";
import { IngredientForm } from "./IngredientForm";
import { PackagesModal } from "./PackagesModal";

const MANAGER = ["catalog.view_catalog", "catalog.manage_products", "catalog.manage_categories"];

function asManager() {
  server.use(http.get(API.me, () => okJson(makeMe({ permissions: MANAGER }))));
}

describe("the category form", () => {
  it("suggests a slug from the Spanish name while creating", async () => {
    asManager();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);

    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Lácteos y Quesos");

    expect(screen.getByLabelText(/Identificador/)).toHaveValue("lacteos-y-quesos");
  });

  it("stops suggesting once the slug has been typed into", async () => {
    asManager();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);

    await userEvent.type(await screen.findByLabelText(/Identificador/), "quesos");
    await userEvent.type(screen.getByLabelText(/^Nombre/), "Lácteos");

    expect(screen.getByLabelText(/Identificador/)).toHaveValue("quesos");
  });

  it("moves an existing category's slug with its name", async () => {
    asManager();
    renderWithProviders(
      <CategoryForm opened category={makeCategory({ slug: "lacteos" })} onClose={vi.fn()} />,
    );

    const name = await screen.findByLabelText(/^Nombre/);
    await userEvent.clear(name);
    await userEvent.type(name, "Quesos finos");

    expect(screen.getByLabelText(/Identificador/)).toHaveValue("quesos-finos");
  });

  it("seeds every field from the row it was opened on", async () => {
    asManager();
    renderWithProviders(
      <CategoryForm
        opened
        category={makeCategory({ name: "Lacteos", sort_order: 40 })}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByLabelText(/^Nombre/)).toHaveValue("Lacteos");
    expect(screen.getByLabelText(/Orden/)).toHaveValue("40");
  });

  it("patches only the row it was opened on", async () => {
    asManager();
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.patch(API.category, async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return okJson(makeCategory());
      }),
    );
    renderWithProviders(<CategoryForm opened category={makeCategory()} onClose={vi.fn()} />);

    await userEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toMatchObject({ slug: "lacteos", sort_order: 100, active: true });
  });

  it("shows a banner for a failure that belongs to no field", async () => {
    asManager();
    server.use(
      http.post(API.categories, () => failJson(500, "internal_error", "La base no responde.")),
    );
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);

    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Quesos");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("La base no responde.")).toBeInTheDocument();
  });

  it("closes without saving when cancelled", async () => {
    asManager();
    const onClose = vi.fn();
    renderWithProviders(<CategoryForm opened onClose={onClose} />);

    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    expect(onClose).toHaveBeenCalled();
  });
});

describe("the categories screen", () => {
  it("shows an empty state and a reason when the list fails", async () => {
    asManager();
    server.use(http.get(API.categories, () => failJson(500, "internal_error", "Boom.")));

    renderWithProviders(
      <CategoriesPage page={1} search="" onPageChange={vi.fn()} onSearchChange={vi.fn()} />,
    );

    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("asks the parent to change the page", async () => {
    asManager();
    const onPageChange = vi.fn();
    server.use(
      http.get(API.categories, () =>
        okJson([makeCategory()], { total: 60, pages: 3, page: 1, page_size: 20 }),
      ),
    );

    renderWithProviders(
      <CategoriesPage page={1} search="" onPageChange={onPageChange} onSearchChange={vi.fn()} />,
    );
    await screen.findByText("Lacteos");

    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));

    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("deletes a category once confirmed", async () => {
    asManager();
    let deleted = false;
    server.use(
      http.get(API.categories, () => okJson([makeCategory()], { total: 1, pages: 1 })),
      http.delete(API.category, () => {
        deleted = true;
        return new Response(null, { status: 204 });
      }),
    );

    renderWithProviders(
      <CategoriesPage page={1} search="" onPageChange={vi.fn()} onSearchChange={vi.fn()} />,
    );
    await screen.findByText("Lacteos");
    await userEvent.click(screen.getByRole("button", { name: "Eliminar: Lacteos" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(deleted).toBe(true));
  });
});

describe("the packages dialog", () => {
  const flour = makeIngredient();

  function renderPackages() {
    return renderWithProviders(<PackagesModal opened ingredient={flour} onClose={vi.fn()} />);
  }

  it("says so when the ingredient has none", async () => {
    asManager();
    server.use(http.get(API.purchasePackages, () => okJson([], { total: 0, pages: 1 })));

    renderPackages();

    expect(await screen.findByText(/Sin presentaciones/)).toBeInTheDocument();
  });

  it("shows the size in base units and the derived unit cost", async () => {
    asManager();
    server.use(
      http.get(API.purchasePackages, () => okJson([makePackage()], { total: 1, pages: 1 })),
    );

    renderPackages();

    expect(await screen.findByText("Costal 25 kg")).toBeInTheDocument();
    expect(screen.getByText(/25,000/)).toBeInTheDocument();
    expect(screen.getByText("Costco")).toBeInTheDocument();
  });

  it("leaves the size out of an edit that did not touch it", async () => {
    /** Blank means "unchanged": the stored size is in base units, and the
     * form will not guess what the typed unit was. */
    asManager();
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.get(API.purchasePackages, () => okJson([makePackage()], { total: 1, pages: 1 })),
      http.patch(API.purchasePackage, async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return okJson(makePackage());
      }),
    );

    renderPackages();
    await screen.findByText("Costal 25 kg");
    await userEvent.click(screen.getByRole("button", { name: "Editar: Costal 25 kg" }));
    const price = await screen.findByLabelText(/Último precio/);
    await userEvent.clear(price);
    await userEvent.type(price, "750");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toMatchObject({ last_price: "750" });
    expect(patched).not.toHaveProperty("qty");
  });

  it("deletes a package once confirmed", async () => {
    asManager();
    let deleted = false;
    server.use(
      http.get(API.purchasePackages, () => okJson([makePackage()], { total: 1, pages: 1 })),
      http.delete(API.purchasePackage, () => {
        deleted = true;
        return new Response(null, { status: 204 });
      }),
    );

    renderPackages();
    await screen.findByText("Costal 25 kg");
    await userEvent.click(screen.getByRole("button", { name: "Eliminar: Costal 25 kg" }));

    // By name: the packages list is itself a dialog, and it is still on its way
    // out while the confirmation arrives.
    const dialog = await screen.findByRole("dialog", { name: "Eliminar" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(deleted).toBe(true));
  });

  it("starts a new package on the unit the shop buys in", async () => {
    /** Kilos for a mass, litres for a volume: "25 kg" is one keystroke,
     * "25000 g" is five and a chance to slip a zero. */
    asManager();
    server.use(http.get(API.purchasePackages, () => okJson([], { total: 0, pages: 1 })));

    renderPackages();
    await userEvent.click(await screen.findByRole("button", { name: "Nueva presentación" }));

    // The select's own input, by role: the label is also on a wrapper element.
    const unit = await screen.findByRole("combobox", { name: "Unidad" });
    expect(unit).toHaveValue("kg");
  });

  it("starts a volume's package on litres", async () => {
    asManager();
    server.use(http.get(API.purchasePackages, () => okJson([], { total: 0, pages: 1 })));

    renderWithProviders(
      <PackagesModal
        opened
        ingredient={makeIngredient({ base_unit: "ml", dimension: "volume" })}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Nueva presentación" }));

    // The select's own input, by role: the label is also on a wrapper element.
    const unit = await screen.findByRole("combobox", { name: "Unidad" });
    expect(unit).toHaveValue("l");
  });

  it("renders no dialog at all without an ingredient", () => {
    /** Mantine injects its stylesheet regardless, so the absence worth
     * asserting is the dialog's, not the DOM's. */
    asManager();
    renderWithProviders(<PackagesModal opened ingredient={undefined} onClose={vi.fn()} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("validation before the request is sent", () => {
  /** Counts writes, so "nothing was sent" is asserted rather than assumed. */
  function countWrites() {
    const writes: string[] = [];
    const record = ({ request }: { request: Request }) => {
      writes.push(request.method);
      return okJson({});
    };
    server.use(
      http.post(API.categories, record),
      http.post(API.ingredients, record),
      http.post(API.purchasePackages, record),
    );
    return writes;
  }
  const save = () => userEvent.click(screen.getByRole("button", { name: "Guardar" }));

  it("holds back an empty category and names each missing field", async () => {
    asManager();
    const writes = countWrites();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);
    await screen.findByLabelText(/^Nombre/);

    await save();

    expect(screen.getAllByText("Este campo es obligatorio.")).toHaveLength(2);
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(screen.getByLabelText(/^Nombre/)).toHaveFocus());
    expect(writes).toEqual([]);
  });

  it("refuses a slug with spaces and an order out of range", async () => {
    asManager();
    const writes = countWrites();
    renderWithProviders(<CategoryForm opened category={makeCategory()} onClose={vi.fn()} />);
    const slugInput = await screen.findByLabelText(/Identificador/);
    await userEvent.clear(slugInput);
    await userEvent.type(slugInput, "dos palabras");
    const order = screen.getByLabelText(/Orden/);
    await userEvent.clear(order);
    await userEvent.type(order, "40000");

    await save();

    expect(screen.getByText("Usa solo letras, números y guiones.")).toBeInTheDocument();
    expect(screen.getByText("El valor está fuera del rango permitido.")).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("refuses a negative cost and too many decimals, with the column's places", async () => {
    asManager();
    const writes = countWrites();
    renderWithProviders(<IngredientForm opened onClose={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Sal");
    const cost = screen.getByLabelText(/^Costo por/);
    await userEvent.clear(cost);
    await userEvent.type(cost, "-1");
    const par = screen.getByLabelText(/Nivel objetivo/);
    await userEvent.clear(par);
    await userEvent.type(par, "1.0001");

    await save();

    expect(screen.getByText(/hasta 6 decimales/)).toBeInTheDocument();
    expect(screen.getByText(/hasta 3 decimales/)).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("refuses amounts too large for the column, by the unit they are typed in", async () => {
    asManager();
    const writes = countWrites();
    renderWithProviders(<IngredientForm opened onClose={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Sal");
    for (const [label, value] of [
      [/^Costo por/, "10000000000"],
      [/Nivel objetivo/, "100000000"],
      [/mínimo/i, "100000000"],
    ] as const) {
      const input = screen.getByLabelText(label);
      await userEvent.clear(input);
      await userEvent.type(input, value);
    }

    await save();

    expect(screen.getAllByText("El valor está fuera del rango permitido.")).toHaveLength(3);
    expect(writes).toEqual([]);
  });

  it("refuses a package price too large for the column", async () => {
    asManager();
    const writes = countWrites();
    server.use(http.get(API.purchasePackages, () => okJson([], { total: 0, pages: 1 })));
    renderWithProviders(<PackagesModal opened ingredient={makeIngredient()} onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Nueva presentación" }));
    await userEvent.type(await screen.findByLabelText(/Etiqueta/), "Costal");
    await userEvent.type(screen.getByLabelText(/Cantidad/), "25");
    await userEvent.type(screen.getByLabelText(/precio/i), "10000000000");

    await save();

    expect(screen.getByText("El valor está fuera del rango permitido.")).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("judges a changed field as it is left, and not one only passed through", async () => {
    asManager();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);
    const name = await screen.findByLabelText(/^Nombre/);
    await userEvent.tab();
    expect(screen.queryByText("Este campo es obligatorio.")).not.toBeInTheDocument();

    await userEvent.type(name, "a");
    await userEvent.clear(name);
    await userEvent.tab();

    expect(screen.getByText("Este campo es obligatorio.")).toBeInTheDocument();
  });

  it("clears a message as soon as the field is corrected", async () => {
    asManager();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);
    await screen.findByLabelText(/^Nombre/);
    await save();

    await userEvent.type(screen.getByLabelText(/^Nombre/), "Quesos");

    expect(screen.queryByText("Este campo es obligatorio.")).not.toBeInTheDocument();
  });

  it("refuses a package of size zero", async () => {
    asManager();
    const writes = countWrites();
    server.use(http.get(API.purchasePackages, () => okJson([], { total: 0, pages: 1 })));
    renderWithProviders(<PackagesModal opened ingredient={makeIngredient()} onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Nueva presentación" }));
    await userEvent.type(await screen.findByLabelText(/Etiqueta/), "Costal");
    await userEvent.type(screen.getByLabelText(/Cantidad/), "0");

    await save();

    expect(screen.getByText("El valor está fuera del rango permitido.")).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("shows the server's refusal on its field once the browser is satisfied", async () => {
    asManager();
    server.use(
      http.post(API.categories, () =>
        failJson(400, "validation_error", "Revisa los campos.", { slug: ["Ya existe."] }),
      ),
    );
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Quesos");

    await save();

    expect(await screen.findByText("Ya existe.")).toBeInTheDocument();
  });
});

describe("adding a related record from the ingredient form", () => {
  const MANAGER_WITH_BRANDS = [...MANAGER, "catalog.manage_brands"];

  function asBrandManager() {
    server.use(http.get(API.me, () => okJson(makeMe({ permissions: MANAGER_WITH_BRANDS }))));
  }

  it.each([
    ["Nueva categoría", "Categoría", API.categories],
    ["Nueva marca", "Marca", API.brands],
  ])("%s keeps the draft and selects the new row", async (button, label, url) => {
    asBrandManager();
    let created = false;
    const row = { id: 9, name: "Nuevo", slug: "nuevo", sort_order: 100, active: true };
    server.use(
      http.get(url, () => okJson(created ? [row] : [], { total: created ? 1 : 0, pages: 1 })),
      http.post(url, () => {
        created = true;
        return okJson(row);
      }),
    );
    const onClose = vi.fn();
    renderWithProviders(<IngredientForm opened onClose={onClose} />);
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Harina");

    await userEvent.click(await screen.findByRole("button", { name: button }));
    const dialog = await screen.findByRole("dialog", { name: button });
    await userEvent.type(within(dialog).getByLabelText(/^Nombre/), "Nuevo");
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(screen.getByLabelText(label)).toHaveValue("9"));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Harina");
    expect(screen.getByRole("button", { name: button })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the top dialog on Escape", async () => {
    asBrandManager();
    const onClose = vi.fn();
    renderWithProviders(<IngredientForm opened onClose={onClose} />);
    await userEvent.click(await screen.findByRole("button", { name: "Nueva marca" }));
    await screen.findByRole("dialog", { name: "Nueva marca" });

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers no add button without the permission", async () => {
    server.use(
      http.get(API.me, () => okJson(makeMe({ permissions: ["catalog.manage_products"] }))),
    );
    renderWithProviders(<IngredientForm opened onClose={vi.fn()} />);
    await screen.findByLabelText("Marca");

    expect(screen.queryByRole("button", { name: "Nueva marca" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nueva categoría" })).not.toBeInTheDocument();
  });
});

describe("amounts in the unit a person thinks in", () => {
  it("takes kilos, shows what they equal and sends the unit with them", async () => {
    asManager();
    let posted: Record<string, unknown> | null = null;
    server.use(
      http.post(API.ingredients, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return okJson(makeIngredient());
      }),
    );
    renderWithProviders(<IngredientForm opened onClose={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Harina");
    const type = async (label: RegExp, value: string) => {
      const input = screen.getByLabelText(label);
      await userEvent.clear(input);
      await userEvent.type(input, value);
    };
    await type(/^Costo por kg/, "120");
    await type(/^Nivel objetivo \(kg\)/, "5");

    expect(screen.getByText("= $0.12 por g")).toBeInTheDocument();
    expect(screen.getByText("= 5,000 g")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posted).not.toBeNull());
    expect(posted).toMatchObject({ entry_unit: "kg", current_unit_cost: "120", par_qty_base: "5" });
  });

  it("shows a stored row per kilo, and restates it when the unit changes", async () => {
    asManager();
    renderWithProviders(<IngredientForm opened ingredient={makeIngredient()} onClose={vi.fn()} />);

    expect(await screen.findByLabelText(/^Costo por kg/)).toHaveValue("28");
    expect(screen.getByLabelText(/^Nivel objetivo/)).toHaveValue("50");
    await userEvent.selectOptions(screen.getByLabelText("Capturar cantidades en"), "g");

    expect(screen.getByLabelText(/^Costo por g/)).toHaveValue("0.028");
    expect(screen.getByLabelText(/^Nivel objetivo/)).toHaveValue("50000");
  });

  it("asks for density and catch weight only where they can apply", async () => {
    asManager();
    renderWithProviders(<IngredientForm opened onClose={vi.fn()} />);
    await screen.findByLabelText(/Densidad/);
    expect(screen.queryByLabelText("Peso variable")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Unidad base"), "each");

    expect(screen.queryByLabelText(/Densidad/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Peso variable")).toBeInTheDocument();
  });
});
