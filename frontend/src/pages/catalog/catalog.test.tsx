/**
 * The catalogue's write paths, and who is shown them.
 *
 * Two things are being protected here. The first is the permission rule: a
 * user who may read the catalogue but not manage it must see no write
 * affordances at all -- not disabled ones. The second is what actually
 * travels: an edit has to send the category *id*, and a package has to send
 * `qty` + `unit` so the server performs the single conversion (ADR-0002).
 *
 * The gating assertions are about the interface only. The server refuses the
 * write whatever the client draws, which is what `test_catalog_api.py` pins.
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

import { INGREDIENT_LIST } from "@/lib/listSpecs";
import { toListView } from "@/lib/listState";
import { CategoriesPage } from "./CategoriesPage";
import { IngredientsPage } from "../IngredientsPage";

const DEFAULT_VIEW = toListView({}, INGREDIENT_LIST);

const READ_ONLY = ["catalog.view_catalog"];
const MANAGER = ["catalog.view_catalog", "catalog.manage_products", "catalog.manage_categories"];

function signedInWith(permissions: string[]) {
  server.use(http.get(API.me, () => okJson(makeMe({ permissions }))));
}

function listReturns(rows: ReturnType<typeof makeIngredient>[]) {
  server.use(
    http.get(API.ingredients, () => okJson(rows, { total: rows.length, pages: 1 })),
    http.get(API.categories, () => okJson([makeCategory()], { total: 1, pages: 1 })),
  );
}

function renderIngredients(onViewChange = vi.fn()) {
  return renderWithProviders(<IngredientsPage view={DEFAULT_VIEW} onViewChange={onViewChange} />);
}

describe("what a read-only user is shown", () => {
  it("offers no way to create, edit or delete an ingredient", async () => {
    signedInWith(READ_ONLY);
    listReturns([makeIngredient()]);

    renderIngredients();
    await screen.findByText("Harina 000");

    expect(screen.queryByRole("button", { name: "Nuevo ingrediente" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Editar:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Eliminar:/ })).not.toBeInTheDocument();
  });

  it("offers no way to create or change a category", async () => {
    signedInWith(READ_ONLY);
    server.use(http.get(API.categories, () => okJson([makeCategory()], { total: 1, pages: 1 })));

    renderWithProviders(
      <CategoriesPage page={1} search="" onPageChange={vi.fn()} onSearchChange={vi.fn()} />,
    );
    await screen.findByText("Lacteos");

    expect(screen.queryByRole("button", { name: "Nueva categoría" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Editar:/ })).not.toBeInTheDocument();
  });

  it("still shows the data: reading is what the permission is for", async () => {
    signedInWith(READ_ONLY);
    listReturns([makeIngredient()]);

    renderIngredients();

    expect(await screen.findByText("Harina 000")).toBeInTheDocument();
  });
});

describe("what a manager is shown", () => {
  it("offers the write actions", async () => {
    signedInWith(MANAGER);
    listReturns([makeIngredient()]);

    renderIngredients();
    await screen.findByText("Harina 000");

    expect(screen.getByRole("button", { name: "Nuevo ingrediente" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar: Harina 000" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar: Harina 000" })).toBeInTheDocument();
  });
});

describe("creating an ingredient", () => {
  it("posts what was typed and closes the dialog", async () => {
    signedInWith(MANAGER);
    listReturns([]);
    let posted: Record<string, unknown> | null = null;
    server.use(
      http.post(API.ingredients, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return okJson(makeIngredient({ name: "Queso" }));
      }),
    );

    renderIngredients();
    await userEvent.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Queso");
    await userEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posted).not.toBeNull());
    expect(posted).toMatchObject({ name: "Queso", base_unit: "g" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Nuevo ingrediente" })).not.toBeInTheDocument(),
    );
  });

  it("shows a field error against the field the server named", async () => {
    signedInWith(MANAGER);
    listReturns([]);
    server.use(
      http.post(API.ingredients, () =>
        failJson(400, "validation_error", "Revisa los campos.", {
          density_g_per_ml: ["Un líquido pesado necesita densidad."],
        }),
      ),
    );

    renderIngredients();
    await userEvent.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));
    await userEvent.type(await screen.findByLabelText(/^Nombre/), "Aceite");
    await userEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("Un líquido pesado necesita densidad.")).toBeInTheDocument();
    // The dialog stays open: the person has something to fix in it.
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });
});

describe("editing an ingredient", () => {
  it("sends the category id, not the name shown in the table", async () => {
    /** The table renders "Lacteos"; the API wants 3. */
    signedInWith(MANAGER);
    listReturns([makeIngredient({ category: 3 })]);
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.patch(API.ingredient, async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return okJson(makeIngredient({ category: 3 }));
      }),
    );

    renderIngredients();
    await screen.findByText("Harina 000");
    expect(await within(screen.getByRole("table")).findByText("Lacteos")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Editar: Harina 000" }));
    await userEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toMatchObject({ category: 3 });
  });
});

describe("deleting an ingredient", () => {
  it("asks first, names the row, and then deletes", async () => {
    signedInWith(MANAGER);
    listReturns([makeIngredient()]);
    let deleted = false;
    server.use(
      http.delete(API.ingredient, () => {
        deleted = true;
        return new Response(null, { status: 204 });
      }),
    );

    renderIngredients();
    await screen.findByText("Harina 000");
    await userEvent.click(screen.getByRole("button", { name: "Eliminar: Harina 000" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Harina 000/)).toBeInTheDocument();
    expect(deleted).toBe(false);

    await userEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(deleted).toBe(true));
  });

  it("keeps the server's reason when the delete is refused", async () => {
    /** Usually a protected relation, and the server's message says which. */
    signedInWith(MANAGER);
    listReturns([makeIngredient()]);
    server.use(
      http.delete(API.ingredient, () =>
        failJson(409, "conflict", "Una receta todavía usa este ingrediente."),
      ),
    );

    renderIngredients();
    await screen.findByText("Harina 000");
    await userEvent.click(screen.getByRole("button", { name: "Eliminar: Harina 000" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    expect(await screen.findByText("Una receta todavía usa este ingrediente.")).toBeInTheDocument();
  });
});

describe("purchase packages", () => {
  it("sends a human unit and lets the server convert", async () => {
    /** "25 kg", never 25000: one conversion, on the server (ADR-0002). */
    signedInWith(MANAGER);
    listReturns([makeIngredient()]);
    let posted: Record<string, unknown> | null = null;
    server.use(
      http.get(API.purchasePackages, () => okJson([makePackage()], { total: 1, pages: 1 })),
      http.post(API.purchasePackages, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return okJson(makePackage());
      }),
    );

    renderIngredients();
    await screen.findByText("Harina 000");
    await userEvent.click(screen.getByRole("button", { name: /Presentaciones/ }));
    await screen.findByText("Costal 25 kg");
    await userEvent.click(screen.getByRole("button", { name: "Nueva presentación" }));
    await userEvent.type(await screen.findByLabelText(/Etiqueta/), "Costal 50 kg");
    await userEvent.type(await screen.findByLabelText(/^Cantidad/), "50");
    await userEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(posted).not.toBeNull());
    expect(posted).toMatchObject({ label: "Costal 50 kg", qty: "50", unit: "kg" });
    expect(posted).not.toHaveProperty("qty_in_base");
  });
});
