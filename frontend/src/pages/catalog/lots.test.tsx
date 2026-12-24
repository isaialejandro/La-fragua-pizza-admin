import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";

import type { StockLot } from "@/api/queries";
import { expiryKey, expiryTone, lotQuantity, today, occurredAt } from "@/lib/lots";
import { NotificationsMenu } from "@/shell/NotificationsMenu";
import { renderWithProviders } from "@/test/renderWithProviders";
import { API, makeIngredient, makeMe, makePackage, okJson, server } from "@/test/server";

import { LotsModal } from "./LotsModal";

const lot = (overrides: Partial<StockLot> = {}): StockLot => ({
  id: 1,
  ingredient: 7,
  ingredient_name: "Leche",
  brand_name: "Alpura",
  base_unit: "ml",
  package: null,
  qty_base: "12000.000",
  remaining: "12000.000",
  unit_cost_base: null,
  received_on: "2026-12-01",
  expires_on: "2026-12-24",
  days_left: 2,
  ...overrides,
});

const milk = makeIngredient({
  id: 7,
  name: "Leche",
  base_unit: "ml",
  purchase_packages: [makePackage({ id: 3, label: "Tetrapack 1 L" })],
});

function signedInWith(rows: StockLot[]) {
  server.use(
    http.get(API.me, () =>
      okJson(makeMe({ permissions: ["inventory.view_stock", "inventory.register_purchase"] })),
    ),
    http.get(API.stockLots, () => okJson(rows, { total: rows.length, page: 1, pages: 1 })),
    http.get(API.purchasePackages, () =>
      okJson(milk.purchase_packages, { total: 1, page: 1, pages: 1 }),
    ),
  );
}

describe("lot labels", () => {
  it("reads quantity in litres and says how close expiry is", () => {
    expect(lotQuantity(lot())).toBe("12 L");
    expect([expiryKey(-1), expiryKey(0), expiryKey(3)]).toEqual([
      "lots.expired",
      "lots.expiresToday",
      "lots.expiresIn",
    ]);
    expect(expiryTone(lot({ days_left: -1 }))).toBe("err");
    expect(expiryTone(lot({ days_left: 7 }))).toBe("warn");
    expect(expiryTone(lot({ days_left: 8 }))).toBe("ok");
    expect(expiryTone(lot({ remaining: "0.000" }))).toBe("neutral");
    expect(lotQuantity(lot({ remaining: "500.000" }))).toBe("0.5 L");
    expect(today(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("the bell", () => {
  it("counts and names the lots about to expire, with their brand", async () => {
    signedInWith([lot(), lot({ id: 2, days_left: -1, brand_name: null })]);
    renderWithProviders(<NotificationsMenu />);

    await userEvent.click(await screen.findByRole("button", { name: "Avisos (2)" }));

    expect(await screen.findByText("Leche · Alpura")).toBeInTheDocument();
    expect(screen.getByText(/Caducó hace 1 día/)).toBeInTheDocument();
  });

  it("says there is nothing when nothing expires", async () => {
    signedInWith([]);
    renderWithProviders(<NotificationsMenu />);

    await userEvent.click(screen.getByRole("button", { name: "Avisos" }));

    expect(await screen.findByText("Sin avisos.")).toBeInTheDocument();
  });
});

describe("dating a posting", () => {
  it("sends nothing for today and midday for an earlier day", () => {
    expect(occurredAt(today())).toEqual({});
    expect(occurredAt("2026-01-05")).toEqual({
      occurred_at: new Date(2026, 0, 5, 12).toISOString(),
    });
  });
});

describe("an expired lot", () => {
  it("opens the waste form filled in, and only offers that for expired stock", async () => {
    signedInWith([lot({ id: 7, days_left: -2, remaining: "1500.000" }), lot({ id: 8 })]);
    server.use(
      http.get(API.me, () =>
        okJson(makeMe({ permissions: ["inventory.view_stock", "inventory.register_waste"] })),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<LotsModal opened ingredient={milk} onClose={() => {}} />);

    await user.click(await screen.findByRole("button", { name: "Registrar como merma" }));
    const form = screen.getByRole("dialog", { name: "Registrar merma" });

    expect(within(form).getByLabelText(/^Cantidad/)).toHaveValue("1500");
    expect(within(form).getByLabelText(/^Motivo/)).toHaveValue("expired");
  });
});

describe("registering lots", () => {
  it("will not save without an expiry date, then sends packages counted", async () => {
    const sent = vi.fn();
    signedInWith([]);
    server.use(
      http.post(API.stockLots, async ({ request }) => {
        sent(await request.json(), request.headers.get("Idempotency-Key"));
        return okJson(lot());
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<LotsModal opened ingredient={milk} onClose={() => {}} />);

    await user.click(await screen.findByRole("button", { name: "Registrar lote" }));
    const form = screen.getByRole("dialog", { name: "Registrar lote" });
    await user.selectOptions(within(form).getByLabelText("Cómo llegó"), "3");
    const count = within(form).getByLabelText("Número de paquetes *", { exact: false });
    await user.clear(count);
    await user.type(count, "12");
    await user.click(within(form).getByRole("button", { name: "Guardar" }));

    expect(within(form).getByText("Este campo es obligatorio.")).toBeInTheDocument();
    expect(sent).not.toHaveBeenCalled();

    await user.click(within(form).getByRole("textbox", { name: /^Caducidad/ }));
    await user.click(screen.getByRole("button", { name: "Hoy" }));
    await user.click(within(form).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(
        expect.objectContaining({
          ingredient: 7,
          package: 3,
          package_count: 12,
          expires_on: today(),
        }),
        expect.stringMatching(/^[0-9a-f]{32}$/),
      ),
    );
  });

  it("shows what is left and offers no way to rewrite history", async () => {
    signedInWith([lot({ remaining: "0.000" })]);
    renderWithProviders(<LotsModal opened ingredient={milk} onClose={() => {}} />);

    expect(await screen.findByText("Agotado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar|Marcar/ })).not.toBeInTheDocument();
  });

  it("offers no new lot for an ingredient that holds no stock", async () => {
    signedInWith([lot()]);
    renderWithProviders(
      <LotsModal opened ingredient={{ ...milk, is_tracked: false }} onClose={() => {}} />,
    );

    await screen.findByText("Caduca en 2 día(s)");
    expect(screen.queryByRole("button", { name: "Registrar lote" })).not.toBeInTheDocument();
  });
});
