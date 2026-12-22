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
import { PackagesModal } from "./PackagesModal";

const MANAGER = ["catalog.view_catalog", "catalog.manage_products", "catalog.manage_categories"];

function asManager() {
  server.use(http.get(API.me, () => okJson(makeMe({ permissions: MANAGER }))));
}

describe("the category form", () => {
  it("suggests a slug from the Spanish name while creating", async () => {
    asManager();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);

    await userEvent.type(await screen.findByLabelText(/Nombre \(español\)/), "Lácteos y Quesos");

    expect(screen.getByLabelText(/Identificador/)).toHaveValue("lacteos-y-quesos");
  });

  it("stops suggesting once the slug has been typed into", async () => {
    /** The slug appears in links and reports; a later typo fix must not move it. */
    asManager();
    renderWithProviders(<CategoryForm opened onClose={vi.fn()} />);

    await userEvent.type(await screen.findByLabelText(/Identificador/), "quesos");
    await userEvent.type(screen.getByLabelText(/Nombre \(español\)/), "Lácteos");

    expect(screen.getByLabelText(/Identificador/)).toHaveValue("quesos");
  });

  it("leaves an existing category's slug alone when its name is corrected", async () => {
    asManager();
    renderWithProviders(
      <CategoryForm opened category={makeCategory({ slug: "lacteos" })} onClose={vi.fn()} />,
    );

    const name = await screen.findByLabelText(/Nombre \(español\)/);
    await userEvent.clear(name);
    await userEvent.type(name, "Lácteos");

    expect(screen.getByLabelText(/Identificador/)).toHaveValue("lacteos");
  });

  it("seeds every field from the row it was opened on", async () => {
    asManager();
    renderWithProviders(
      <CategoryForm
        opened
        category={makeCategory({ name_es: "Lacteos", name_en: "Dairy", sort_order: 40 })}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByLabelText(/Nombre \(español\)/)).toHaveValue("Lacteos");
    expect(screen.getByLabelText(/Nombre \(inglés\)/)).toHaveValue("Dairy");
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

    await userEvent.type(await screen.findByLabelText(/Nombre \(español\)/), "Quesos");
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

    await userEvent.click(screen.getByRole("button", { name: "2" }));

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
