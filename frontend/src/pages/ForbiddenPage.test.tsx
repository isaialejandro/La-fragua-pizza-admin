/**
 * The page that exists because of a reported defect: logged out, the
 * ingredient table rendered empty. An empty list and a refusal look identical
 * to whoever is standing at the counter, and only one of them is fixed by
 * asking an administrator.
 */

import { screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { ForbiddenPage } from "./ForbiddenPage";
import { renderWithProviders } from "@/test/renderWithProviders";

/** The page uses a <Link>, so it needs a router around it. */
function renderAtRoot(ui: React.ReactElement) {
  const rootRoute = createRootRoute();
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => ui,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });

  return renderWithProviders(<RouterProvider router={router} />);
}

describe("<ForbiddenPage>", () => {
  it("says you may not see this, rather than showing nothing", async () => {
    renderAtRoot(<ForbiddenPage />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "No tienes permiso para ver esto" }),
    ).toBeInTheDocument();
  });

  it("says what to do about it", async () => {
    renderAtRoot(<ForbiddenPage />);

    expect(
      await screen.findByText("Pide a un administrador que te asigne el permiso necesario."),
    ).toBeInTheDocument();
  });

  it("announces itself, so it is not a silent change of screen", async () => {
    renderAtRoot(<ForbiddenPage />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("offers a way out", async () => {
    renderAtRoot(<ForbiddenPage />);

    expect(await screen.findByRole("link", { name: "Ir al inicio" })).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = renderAtRoot(<ForbiddenPage />);
    await screen.findByRole("alert");

    expect(await axe(container)).toHaveNoViolations();
  });
});
