import { act, render as rtlRender, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "./I18nProvider";
import { readStoredLocale, useI18n, useT } from "./context";

function wrapper({ children }: { children: ReactNode }) {
  return <I18nProvider>{children}</I18nProvider>;
}

describe("interface language", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("defaults to Spanish, because the shop runs in Spanish", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });

    expect(result.current.locale).toBe("es");
    expect(result.current.t("auth.signIn")).toBe("Iniciar sesión");
  });

  it("translates the same key in English once switched", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });

    act(() => result.current.setLocale("en"));

    expect(result.current.t("auth.signIn")).toBe("Sign in");
  });

  it("remembers the choice for the next visit", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });

    act(() => result.current.setLocale("en"));

    expect(readStoredLocale()).toBe("en");
  });

  it("ignores a stored value that is not a language we ship", () => {
    localStorage.setItem("lafragua.locale", "fr");

    expect(readStoredLocale()).toBeUndefined();
  });

  it("survives a browser that refuses storage", () => {
    // Safari in private mode throws from setItem rather than returning.
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });

    expect(readStoredLocale()).toBeUndefined();
  });

  it("sets the document language, so a screen reader announces correctly", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });

    act(() => result.current.setLocale("en"));

    expect(document.documentElement.lang).toBe("en");
  });

  it("interpolates placeholders, and leaves unknown ones alone", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });

    expect(result.current.t("app.name", { unused: "x" })).toBe("La Fragua Pizza Mx");
  });

  it("refuses to work outside a provider, loudly", () => {
    // A silent fallback here would ship untranslated keys to the shop.
    expect(() => renderHook(() => useT())).toThrow(/I18nProvider/);
  });

  it("switches live, with no reload", async () => {
    function Probe() {
      const { t, setLocale } = useI18n();
      return (
        <>
          <p>{t("auth.signIn")}</p>
          <button onClick={() => setLocale("en")}>switch</button>
        </>
      );
    }
    rtlRender(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByText("Iniciar sesión")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "switch" }));

    expect(screen.getByText("Sign in")).toBeInTheDocument();
  });
});
