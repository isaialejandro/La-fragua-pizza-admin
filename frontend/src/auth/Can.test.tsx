import { screen } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vitest";

import { Can } from "./Can";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, makeMe, okJson, server } from "@/test/server";

/** Waits for /me, so `can()` is answering with real data rather than nothing. */
async function renderWhenLoaded(ui: React.ReactElement) {
  renderWithProviders(
    <>
      <p>ready-marker</p>
      {ui}
    </>,
  );
  await screen.findByText("ready-marker");
}

describe("<Can>", () => {
  it("renders the action when the user holds the permission", async () => {
    server.use(
      http.get(API.me, () => okJson(makeMe({ permissions: ["catalog.manage_products"] }))),
    );

    await renderWhenLoaded(
      <Can permission="catalog.manage_products">
        <button>Nuevo ingrediente</button>
      </Can>,
    );

    expect(await screen.findByRole("button", { name: "Nuevo ingrediente" })).toBeInTheDocument();
  });

  it("hides it when they do not", async () => {
    server.use(http.get(API.me, () => okJson(makeMe({ permissions: [] }))));

    await renderWhenLoaded(
      <Can permission="catalog.manage_products">
        <button>Nuevo ingrediente</button>
      </Can>,
    );

    expect(screen.queryByRole("button", { name: "Nuevo ingrediente" })).not.toBeInTheDocument();
  });

  it("shows a fallback where the absence would be confusing", async () => {
    server.use(http.get(API.me, () => okJson(makeMe({ permissions: [] }))));

    await renderWhenLoaded(
      <Can
        permission="catalog.manage_products"
        fallback={<p>Pide a un administrador el permiso para editar.</p>}
      >
        <button>Nuevo ingrediente</button>
      </Can>,
    );

    expect(
      await screen.findByText("Pide a un administrador el permiso para editar."),
    ).toBeInTheDocument();
  });

  it("grants a superuser everything, because the server already does", async () => {
    // The API expands a superuser's permissions, so there is no client-side
    // special case that could disagree with it.
    server.use(
      http.get(API.me, () =>
        okJson(makeMe({ is_superuser: true, permissions: ["catalog.manage_products"] })),
      ),
    );

    await renderWhenLoaded(
      <Can permission="catalog.manage_products">
        <button>Nuevo ingrediente</button>
      </Can>,
    );

    expect(await screen.findByRole("button", { name: "Nuevo ingrediente" })).toBeInTheDocument();
  });
});
