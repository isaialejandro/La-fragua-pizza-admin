import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";

import { App } from "./App";

describe("App", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("exposes semantic landmarks a screen reader can jump between", async () => {
    renderWithProviders(<App />);

    await screen.findByText("Harina 000");

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Navegación principal" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("renders the brand and the current section", async () => {
    renderWithProviders(<App />);

    expect(screen.getByText("La Fragua")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ingredientes" }),
    ).toBeInTheDocument();
  });

  it("marks the active nav link with aria-current", () => {
    renderWithProviders(<App />);

    const active = screen.getByRole("link", { name: "Ingredientes" });

    expect(active).toHaveAttribute("aria-current", "page");
  });

  it("declares a minimum touch target on every nav link", () => {
    renderWithProviders(<App />);

    for (const name of ["Ingredientes", "Panel"]) {
      const link = screen.getByRole("link", { name });
      // jsdom does not resolve CSS custom properties, so a computed-style
      // assertion here would pass against an empty string and prove nothing.
      // This checks the declaration is present; the rendered 44px geometry
      // needs a real browser, which belongs in a Playwright run.
      expect(link.getAttribute("style")).toContain("min-height: var(--touch-min)");
    }
  });

  it("renders the ingredients screen inside main", async () => {
    renderWithProviders(<App />);

    expect(await screen.findByText("Harina 000")).toBeInTheDocument();
    expect(screen.getByRole("main")).toContainElement(screen.getByText("Harina 000"));
  });

  it("reads the initial page from the URL", async () => {
    window.history.replaceState(null, "", "/?page=2");

    renderWithProviders(<App />);

    await screen.findByText("Harina 000");
    expect(window.location.search).toBe("?page=2");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = renderWithProviders(<App />);

    await screen.findByText("Harina 000");

    expect(await axe(container)).toHaveNoViolations();
  });
});
