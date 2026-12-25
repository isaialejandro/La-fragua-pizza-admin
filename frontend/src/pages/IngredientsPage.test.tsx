import { INGREDIENT_LIST } from "@/lib/listSpecs";
import { toListView } from "@/lib/listState";
import { screen } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";
import { API, failJson, makeIngredient, makeMe, okJson, server } from "@/test/server";

import { IngredientsPage } from "./IngredientsPage";

/** The URL state this screen reads, with everything at its default. */
const DEFAULT_VIEW = toListView({}, INGREDIENT_LIST);

function seesCosts() {
  const permissions = ["catalog.view_catalog", "inventory.view_cost"];
  server.use(http.get(API.me, () => okJson(makeMe({ permissions }))));
}

function renderPage(page = 1, onViewChange = vi.fn()) {
  return renderWithProviders(
    <IngredientsPage view={{ ...DEFAULT_VIEW, page }} onViewChange={onViewChange} />,
  );
}

describe("IngredientsPage in English", () => {
  // The language switch used to translate the shell and leave the only screen
  // with data on it in Spanish.
  //
  // `/me` has to say `en` too, not just the initial locale: AuthProvider
  // pushes the user's stored language down once /me resolves, which is the
  // whole point of storing it on the row. Setting only initialLocale makes
  // the assertion race that response.
  function renderInEnglish() {
    server.use(http.get(API.me, () => okJson(makeMe({ language: "en" }))));
    return renderWithProviders(<IngredientsPage view={DEFAULT_VIEW} onViewChange={vi.fn()} />, {
      locale: "en",
    });
  }

  it("translates the table, the units and the counts", async () => {
    server.use(http.get(API.ingredients, () => okJson([makeIngredient()], { total: 2, pages: 1 })));

    renderInEnglish();

    expect(await screen.findByText("Harina 000")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Base unit" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Target level" })).toBeInTheDocument();
    expect(screen.getByText("grams")).toBeInTheDocument();
    expect(screen.getByText("2 ingredients")).toBeInTheDocument();
    expect(screen.queryByText("2 ingredientes")).not.toBeInTheDocument();
  });

  it("translates the empty state", async () => {
    server.use(http.get(API.ingredients, () => okJson([], { total: 0, pages: 1 })));

    renderInEnglish();

    expect(await screen.findByText("No ingredients yet")).toBeInTheDocument();
  });

  it("translates the error state and its retry button", async () => {
    server.use(http.get(API.ingredients, () => failJson(500, "internal_error", "Boom.")));

    renderInEnglish();

    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByText("Could not load")).toBeInTheDocument();
  });
});

describe("IngredientsPage", () => {
  it("renders rows fetched through the typed client", async () => {
    server.use(
      http.get(API.ingredients, () =>
        okJson([makeIngredient(), makeIngredient({ id: 2, name: "Queso mozzarella" })], {
          total: 2,
          pages: 1,
        }),
      ),
    );

    renderPage();

    expect(await screen.findByText("Harina 000")).toBeInTheDocument();
    expect(screen.getByText("Queso mozzarella")).toBeInTheDocument();
    expect(screen.getByText("2 ingredientes")).toBeInTheDocument();
  });

  it("shows no cost column to someone who may not see costs", async () => {
    renderPage();

    expect(await screen.findByText("50 kg")).toBeInTheDocument();
    expect(screen.queryByText("Costo / unidad")).not.toBeInTheDocument();
    expect(screen.queryByText("$28.00 / kg")).not.toBeInTheDocument();
  });

  it("renders quantities as grouped decimal strings", async () => {
    seesCosts();
    renderPage();

    expect(await screen.findByText("50 kg")).toBeInTheDocument();
    expect(screen.getByText("10 kg")).toBeInTheDocument();
    expect(await screen.findByText("$28.00 / kg")).toBeInTheDocument();
  });

  it("sends the requested page as a query parameter", async () => {
    const seen: string[] = [];
    server.use(
      http.get(API.ingredients, ({ request }) => {
        seen.push(new URL(request.url).searchParams.get("page") ?? "");
        return okJson([makeIngredient()], { total: 60, page: 2, pages: 2 });
      }),
    );

    renderPage(2);

    await screen.findByText("Harina 000");
    expect(seen).toEqual(["2"]);
  });

  it("shows a loading state before the response arrives", async () => {
    server.use(
      http.get(API.ingredients, async () => {
        await delay(50);
        return okJson([makeIngredient()]);
      }),
    );

    renderPage();

    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    expect(await screen.findByText("Harina 000")).toBeInTheDocument();
  });

  it("shows the empty state for zero rows", async () => {
    server.use(http.get(API.ingredients, () => okJson([], { total: 0, pages: 1 })));

    renderPage();

    expect(await screen.findByText("Todavía no hay ingredientes")).toBeInTheDocument();
  });

  it("shows the refusal message and its correlation id on a 403", async () => {
    server.use(
      http.get(API.ingredients, () =>
        failJson(
          403,
          "permission_denied",
          "No tienes permiso para ver el catálogo.",
          {},
          "trace-403",
        ),
      ),
    );

    renderPage();

    expect(await screen.findByText("Sin permiso")).toBeInTheDocument();
    expect(screen.getByText("No tienes permiso para ver el catálogo.")).toBeInTheDocument();
    expect(screen.getByText("trace-403")).toBeInTheDocument();
  });

  it("does not offer a retry for a refusal", async () => {
    server.use(http.get(API.ingredients, () => failJson(403, "permission_denied", "Sin acceso.")));

    renderPage();

    await screen.findByText("Sin permiso");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("offers a retry for a server fault", async () => {
    server.use(http.get(API.ingredients, () => failJson(500, "internal_error", "Algo salió mal.")));

    renderPage();

    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("surfaces a connection failure as an error state", async () => {
    // A transport-level failure, as an offline tablet would produce.
    server.use(http.get(API.ingredients, () => HttpResponse.error()));

    renderPage();

    expect(await screen.findByText(/No se pudo conectar/)).toBeInTheDocument();
  });

  it("hides pagination when there is a single page", async () => {
    renderPage();

    await screen.findByText("Harina 000");
    expect(screen.queryByLabelText("Paginación de ingredientes")).not.toBeInTheDocument();
  });

  it("shows pagination when there is more than one page", async () => {
    server.use(
      http.get(API.ingredients, () => okJson([makeIngredient()], { total: 120, pages: 3 })),
    );

    renderPage();

    await screen.findByText("Harina 000");
    expect(await screen.findByLabelText("Paginación de ingredientes")).toBeInTheDocument();
  });

  it("shows the brand under the name of the ingredient that has one", async () => {
    server.use(
      http.get(API.brands, () =>
        okJson([{ id: 4, name: "La Costeña", slug: "c", sort_order: 1, active: true }]),
      ),
      http.get(API.ingredients, () =>
        okJson([makeIngredient({ brand: 4 })], { total: 1, pages: 1 }),
      ),
    );

    renderPage();

    expect(await screen.findByText("La Costeña")).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = renderPage();

    await screen.findByText("Harina 000");

    expect(await axe(container)).toHaveNoViolations();
  });
});
