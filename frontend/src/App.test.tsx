/**
 * The app end to end: routing, the session gate, the shell, and the two
 * preferences in the header.
 *
 * These go through <App />, router and all, rather than rendering the shell
 * directly. The bugs this slice exists to prevent -- a login screen flashing
 * at a signed-in user, a nav link to a page they may not open, an empty table
 * where a refusal belongs -- only appear once those pieces are assembled.
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithProviders } from "@/test/renderWithProviders";
import {
  API,
  failJson,
  makeIngredient,
  makeMe,
  notAuthenticated,
  okJson,
  server,
} from "@/test/server";

import { App } from "./App";

describe("App", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    localStorage.clear();
  });

  describe("when the server cannot be reached", () => {
    // A failed /me says nothing about whether a session exists. Treating it as
    // "not signed in" bounced a working user to a login screen that could not
    // work either, on every backend restart.
    it("does not send the user to the login screen on a server fault", async () => {
      server.use(http.get(API.me, () => failJson(500, "internal_error", "Algo salió mal.")));

      renderWithProviders(<App />);

      await screen.findByRole("alert");
      expect(
        screen.queryByRole("heading", { level: 1, name: "Iniciar sesión" }),
      ).not.toBeInTheDocument();
      expect(window.location.pathname).not.toBe("/login");
    });

    it("offers to try again, and recovers when the server comes back", async () => {
      let attempts = 0;
      server.use(
        http.get(API.me, () => {
          attempts += 1;
          return attempts === 1
            ? failJson(500, "internal_error", "Algo salió mal.")
            : okJson(makeMe());
        }),
      );

      renderWithProviders(<App />);

      await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));

      expect(await screen.findByRole("navigation")).toBeInTheDocument();
    });

    it("still shows the login screen for a genuine refusal", async () => {
      server.use(http.get(API.me, () => notAuthenticated()));

      renderWithProviders(<App />);

      expect(
        await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" }),
      ).toBeInTheDocument();
    });
  });

  describe("forgetting a password", () => {
    beforeEach(() => {
      server.use(http.get(API.me, () => notAuthenticated()));
    });

    it("offers a way out from the login screen", async () => {
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" });

      await userEvent.click(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" }));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Recuperar el acceso" }),
      ).toBeInTheDocument();
    });

    it("says the same thing whether or not the address has an account", async () => {
      // The one assertion that keeps this form from answering "does this
      // person work here?" for anybody who asks it.
      server.use(
        http.post(API.passwordRequest, () => HttpResponse.json({ status: 400 }, { status: 400 })),
      );
      window.history.replaceState(null, "", "/forgot-password");
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Recuperar el acceso" });

      await userEvent.type(screen.getByLabelText(/Correo electrónico/), "nobody@example.com");
      await userEvent.click(screen.getByRole("button", { name: "Enviar el enlace" }));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Revisa tu correo" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("15 minutos");
    });

    it("reports a lockout instead of claiming the mail was sent", async () => {
      server.use(
        http.post(API.passwordRequest, () => HttpResponse.json({ status: 429 }, { status: 429 })),
      );
      window.history.replaceState(null, "", "/forgot-password");
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Recuperar el acceso" });

      await userEvent.type(screen.getByLabelText(/Correo electrónico/), "ana@lafragua.mx");
      await userEvent.click(screen.getByRole("button", { name: "Enviar el enlace" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Demasiadas solicitudes");
    });

    it("has no accessibility violations on the request screen", async () => {
      window.history.replaceState(null, "", "/forgot-password");
      const { container } = renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Recuperar el acceso" });

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("following a reset link", () => {
    beforeEach(() => {
      server.use(http.get(API.me, () => notAuthenticated()));
      window.history.replaceState(null, "", "/reset-password/a-fresh-key");
    });

    it("sets the new password and sends the user to sign in", async () => {
      server.use(http.post(API.passwordReset, () => HttpResponse.json({ status: 200 })));
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Nueva contraseña" });

      await userEvent.type(screen.getByLabelText(/^Contraseña nueva/), "brand-new-pass-9876");
      await userEvent.type(screen.getByLabelText(/Repite la contraseña/), "brand-new-pass-9876");
      await userEvent.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Contraseña actualizada" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toBeInTheDocument();
    });

    it("catches a mistyped confirmation before asking the server", async () => {
      let posted = false;
      server.use(
        http.post(API.passwordReset, () => {
          posted = true;
          return HttpResponse.json({ status: 200 });
        }),
      );
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Nueva contraseña" });

      await userEvent.type(screen.getByLabelText(/^Contraseña nueva/), "brand-new-pass-9876");
      await userEvent.type(screen.getByLabelText(/Repite la contraseña/), "brand-new-pass-9875");
      await userEvent.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

      expect(await screen.findByText("Las dos contraseñas no coinciden.")).toBeInTheDocument();
      expect(posted).toBe(false);
    });

    it("sends an expired key back for a new link, not to a generic error", async () => {
      server.use(
        http.post(API.passwordReset, () =>
          HttpResponse.json(
            { status: 400, errors: [{ param: "key", message: "Invalid or expired key." }] },
            { status: 400 },
          ),
        ),
      );
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Nueva contraseña" });

      await userEvent.type(screen.getByLabelText(/^Contraseña nueva/), "brand-new-pass-9876");
      await userEvent.type(screen.getByLabelText(/Repite la contraseña/), "brand-new-pass-9876");
      await userEvent.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Este enlace ya no sirve" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Pedir un enlace nuevo" })).toBeInTheDocument();
    });

    it("keeps a refused password on the form, where it can be fixed", async () => {
      server.use(
        http.post(API.passwordReset, () =>
          HttpResponse.json(
            {
              status: 400,
              errors: [{ param: "password", message: "Esta contraseña es demasiado corta." }],
            },
            { status: 400 },
          ),
        ),
      );
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Nueva contraseña" });

      await userEvent.type(screen.getByLabelText(/^Contraseña nueva/), "corta");
      await userEvent.type(screen.getByLabelText(/Repite la contraseña/), "corta");
      await userEvent.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

      expect(await screen.findByText("Esta contraseña es demasiado corta.")).toBeInTheDocument();
      // Still on the form, not on the dead-key screen.
      expect(
        screen.getByRole("heading", { level: 1, name: "Nueva contraseña" }),
      ).toBeInTheDocument();
    });

    it("has no accessibility violations on the reset screen", async () => {
      const { container } = renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Nueva contraseña" });

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("when nobody is signed in", () => {
    beforeEach(() => {
      server.use(http.get(API.me, () => notAuthenticated()));
    });

    it("shows the login screen", async () => {
      renderWithProviders(<App />);

      expect(
        await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" }),
      ).toBeInTheDocument();
    });

    it("does not render the shell navigation", async () => {
      renderWithProviders(<App />);

      await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" });

      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    });

    it("reports a rejected sign-in without saying which half was wrong", async () => {
      server.use(
        http.post(API.login, () =>
          HttpResponse.json({ status: 401, errors: [{ code: "invalid" }] }, { status: 401 }),
        ),
      );
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" });

      // Mantine appends " *" to a required field's label, so the accessible
      // name is "Usuario *" -- matched loosely rather than pinning
      // the test to that detail.
      await userEvent.type(screen.getByLabelText(/Usuario/), "ana");
      await userEvent.type(screen.getByLabelText(/Contraseña/), "wrong-password");
      await userEvent.click(screen.getByRole("button", { name: "Iniciar sesión" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Usuario o contraseña incorrectos.");
    });

    it("reports a rate-limit lockout instead of blaming the password", async () => {
      server.use(http.post(API.login, () => HttpResponse.json({ status: 429 }, { status: 429 })));
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" });

      await userEvent.type(screen.getByLabelText(/Usuario/), "ana");
      await userEvent.type(screen.getByLabelText(/Contraseña/), "right-password");
      await userEvent.click(screen.getByRole("button", { name: "Iniciar sesión" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/Demasiados intentos/);
      expect(alert).not.toHaveTextContent("Usuario o contraseña incorrectos.");
    });

    it("has no detectable accessibility violations", async () => {
      const { container } = renderWithProviders(<App />);

      await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" });

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("the account menu", () => {
    it("links to the Django admin when the server says this account may open it", async () => {
      // The link is drawn from `admin_url`, which the server sends only to a
      // staff account. The admin enforces that itself; this is the courtesy.
      server.use(http.get(API.me, () => okJson(makeMe({ admin_url: "/admin/" }))));
      renderWithProviders(<App />);
      await screen.findByRole("navigation");

      await userEvent.click(screen.getByRole("button", { name: "Cuenta" }));

      const link = await screen.findByRole("menuitem", { name: /Panel de Django/ });
      expect(link).toHaveAttribute("href", "/admin/");
    });

    it("draws no admin link at all for an account without it", async () => {
      /** Not a disabled item: an action that cannot be used is not drawn. */
      server.use(http.get(API.me, () => okJson(makeMe({ admin_url: null }))));
      renderWithProviders(<App />);
      await screen.findByRole("navigation");

      await userEvent.click(screen.getByRole("button", { name: "Cuenta" }));

      await screen.findByRole("menuitem", { name: "Cerrar sesión" });
      expect(screen.queryByRole("menuitem", { name: /Panel de Django/ })).not.toBeInTheDocument();
    });

    it("shows the roles as a label rather than as something clickable", async () => {
      server.use(
        http.get(API.me, () => okJson(makeMe({ roles: ["Administrador"], admin_url: null }))),
      );
      renderWithProviders(<App />);
      await screen.findByRole("navigation");

      await userEvent.click(screen.getByRole("button", { name: "Cuenta" }));

      expect(await screen.findByText("Administrador")).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Administrador" })).not.toBeInTheDocument();
    });
  });

  describe("the navigation", () => {
    it("lists both catalogue screens for a user who may read the catalogue", async () => {
      renderWithProviders(<App />);

      const nav = await screen.findByRole("navigation");
      expect(within(nav).getByRole("link", { name: "Ingredientes" })).toBeInTheDocument();
      expect(within(nav).getByRole("link", { name: "Categorías" })).toBeInTheDocument();
    });

    it("lists neither for a user who may not", async () => {
      server.use(http.get(API.me, () => okJson(makeMe({ permissions: [] }))));
      renderWithProviders(<App />);

      const nav = await screen.findByRole("navigation");
      expect(within(nav).queryByRole("link")).not.toBeInTheDocument();
    });
  });

  describe("the list controls in the URL", () => {
    function recordQuery(): URLSearchParams[] {
      const seen: URLSearchParams[] = [];
      server.use(
        http.get(API.ingredients, ({ request }) => {
          seen.push(new URL(request.url).searchParams);
          return okJson([makeIngredient()], { total: 1, pages: 1 });
        }),
      );
      return seen;
    }

    it("sends search, category, status and ordering from the URL", async () => {
      const seen = recordQuery();
      window.history.replaceState(
        null,
        "",
        "/catalog/ingredients?search=harina&category=3&status=inactive&ordering=-current_unit_cost",
      );

      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      const query = seen[seen.length - 1];
      expect(query?.get("search")).toBe("harina");
      expect(query?.get("category")).toBe("3");
      expect(query?.get("active")).toBe("false");
      expect(query?.get("ordering")).toBe("-current_unit_cost");
    });

    it("drops a category that is not an id instead of asking the API for it", async () => {
      /** A hand-edited URL should not produce a 400 the user cannot fix. */
      const seen = recordQuery();
      window.history.replaceState(null, "", "/catalog/ingredients?category=abc");

      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      expect(seen[seen.length - 1]?.has("category")).toBe(false);
    });

    it("puts a sort into the URL when a column header is clicked", async () => {
      recordQuery();
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      await userEvent.click(screen.getByRole("button", { name: "Ordenar por Costo / unidad" }));

      await waitFor(() => expect(window.location.search).toContain("ordering=current_unit_cost"));
    });
  });

  describe("the page number in the URL", () => {
    // This lived in a hand-rolled usePageParam hook until the router took it
    // over. The behaviour it guaranteed has to survive the move.
    function recordPages(): string[] {
      const seen: string[] = [];
      server.use(
        http.get(API.ingredients, ({ request }) => {
          seen.push(new URL(request.url).searchParams.get("page") ?? "");
          return okJson([makeIngredient()], { total: 120, pages: 3 });
        }),
      );
      return seen;
    }

    it("asks for the page the URL names", async () => {
      const seen = recordPages();
      window.history.replaceState(null, "", "/catalog/ingredients?page=3");

      renderWithProviders(<App />);

      await screen.findByText("Harina 000");
      expect(seen).toEqual(["3"]);
    });

    // Page one travels as *no* parameter: it is the default, and a bare
    // `/catalog/ingredients` should not become a longer URL meaning the same.
    it("falls back to the first page when the URL is nonsense", async () => {
      const seen = recordPages();
      window.history.replaceState(null, "", "/catalog/ingredients?page=abc");

      renderWithProviders(<App />);

      await screen.findByText("Harina 000");
      expect(seen).toEqual([""]);
    });

    it("falls back to the first page for zero and negative numbers", async () => {
      const seen = recordPages();
      window.history.replaceState(null, "", "/catalog/ingredients?page=-2");

      renderWithProviders(<App />);

      await screen.findByText("Harina 000");
      expect(seen).toEqual([""]);
    });

    it("writes the page to the URL when the operator turns the page", async () => {
      recordPages();
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      await userEvent.click(await screen.findByRole("button", { name: "2" }));

      await waitFor(() => expect(window.location.search).toBe("?page=2"));
    });

    it("leaves no query string on the first page", async () => {
      recordPages();
      window.history.replaceState(null, "", "/catalog/ingredients?page=2");
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      await userEvent.click(await screen.findByRole("button", { name: "1" }));

      await waitFor(() => expect(window.location.search).toBe(""));
    });
  });

  describe("when a session exists", () => {
    it("lands on the ingredients list rather than an empty dashboard", async () => {
      renderWithProviders(<App />);

      expect(await screen.findByText("Harina 000")).toBeInTheDocument();
      expect(window.location.pathname).toBe("/catalog/ingredients");
    });

    it("exposes semantic landmarks a screen reader can jump between", async () => {
      renderWithProviders(<App />);

      await screen.findByText("Harina 000");

      expect(screen.getByRole("banner")).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Navegación principal" })).toBeInTheDocument();
      expect(screen.getByRole("main")).toBeInTheDocument();
    });

    it("puts a skip link first, for a keyboard user", async () => {
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      const skip = screen.getByRole("link", { name: "Saltar al contenido" });

      expect(skip).toHaveAttribute("href", "#main");
    });

    it("hides a nav link the user has no permission to open", async () => {
      server.use(http.get(API.me, () => okJson(makeMe({ permissions: [], roles: [] }))));
      renderWithProviders(<App />);

      await screen.findByRole("navigation", { name: "Navegación principal" });

      expect(screen.queryByRole("link", { name: "Ingredientes" })).not.toBeInTheDocument();
    });

    it("marks the active nav link with aria-current", async () => {
      renderWithProviders(<App />);

      const link = await screen.findByRole("link", { name: "Ingredientes" });

      await waitFor(() => expect(link).toHaveAttribute("aria-current", "page"));
    });

    it("declares a minimum touch target on the nav link", async () => {
      renderWithProviders(<App />);

      const link = await screen.findByRole("link", { name: "Ingredientes" });

      // jsdom does not resolve CSS custom properties, so a computed-style
      // assertion would pass against an empty string and prove nothing. This
      // checks the declaration is present; the rendered 44px geometry needs a
      // real browser, which belongs in a Playwright run.
      expect(link.getAttribute("style")).toContain("min-height: var(--touch-min)");
    });

    it("renders an unknown address as a 404 inside the shell", async () => {
      window.history.replaceState(null, "", "/catalog/nope");

      renderWithProviders(<App />);

      expect(
        await screen.findByRole("heading", { level: 1, name: "Esta página no existe" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Navegación principal" })).toBeInTheDocument();
    });

    it("has no detectable accessibility violations", async () => {
      const { container } = renderWithProviders(<App />);

      await screen.findByText("Harina 000");

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("preferences in the header", () => {
    it("starts in the language stored on the user, not the browser's", async () => {
      localStorage.setItem("lafragua.locale", "es");
      server.use(http.get(API.me, () => okJson(makeMe({ language: "en" }))));

      renderWithProviders(<App />);

      expect(await screen.findByRole("link", { name: "Ingredients" })).toBeInTheDocument();
    });

    it("switches language instantly and saves it to the user", async () => {
      let patched: unknown;
      server.use(
        http.patch(API.me, async ({ request }) => {
          patched = await request.json();
          return okJson(makeMe({ language: "en" }));
        }),
      );
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      await userEvent.click(screen.getByRole("radio", { name: "English" }));

      expect(await screen.findByRole("link", { name: "Ingredients" })).toBeInTheDocument();
      await waitFor(() => expect(patched).toEqual({ language: "en" }));
    });

    it("offers a theme toggle labelled with what it will do", async () => {
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      const toggle = screen.getByRole("button", { name: "Cambiar a tema oscuro" });
      await userEvent.click(toggle);

      expect(
        await screen.findByRole("button", { name: "Cambiar a tema claro" }),
      ).toBeInTheDocument();
    });

    it("signs out and returns to the login screen", async () => {
      renderWithProviders(<App />);
      await screen.findByText("Harina 000");

      await userEvent.click(screen.getByRole("button", { name: "Cuenta" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Cerrar sesión" }));

      // The cache was cleared, so /me is asked again -- as nobody this time.
      server.use(http.get(API.me, () => notAuthenticated()));

      await waitFor(() => expect(window.location.pathname).toBe("/login"));
    });
  });
});
