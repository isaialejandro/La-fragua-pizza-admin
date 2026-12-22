import { describe, expect, it } from "vitest";

import { MENU, type MenuItem } from "@/mock/shop";

import {
  addItem,
  lineSubtotal,
  MAX_DISCOUNT_PERCENT,
  removeItem,
  setQuantity,
  totals,
  type CartLine,
} from "./cart";

/** Found by name and asserted to exist: an index on the fixture can be undefined. */
function item(name: string): MenuItem {
  const found = MENU.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`fixture has no item named ${name}`);
  return found;
}

const margherita = () => item("Margherita");
const diavola = () => item("Diavola");
const EXTRA_CHEESE = { label: "Queso extra", priceDelta: "25.00" };
const LARGE = { label: "Grande", priceDelta: "60.00" };

describe("adding items", () => {
  it("adds a new line at quantity one", () => {
    const lines = addItem([], margherita());

    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe(1);
  });

  it("merges the same product with the same options into one line", () => {
    const once = addItem([], margherita(), { options: [EXTRA_CHEESE] });
    const twice = addItem(once, margherita(), { options: [EXTRA_CHEESE] });

    expect(twice).toHaveLength(1);
    expect(twice[0]?.quantity).toBe(2);
  });

  it("keeps the same product with different options as separate lines", () => {
    const lines = addItem(addItem([], margherita(), { options: [EXTRA_CHEESE] }), margherita());

    expect(lines).toHaveLength(2);
  });

  it("treats a note as part of the configuration, ignoring surrounding spaces", () => {
    const plain = addItem([], margherita(), { note: "sin orégano" });
    const again = addItem(plain, margherita(), { note: "  sin orégano  " });

    expect(again).toHaveLength(1);
    expect(again[0]?.quantity).toBe(2);
  });

  it("matches options whatever order they were chosen in", () => {
    const first = addItem([], margherita(), { options: [LARGE, EXTRA_CHEESE] });
    const second = addItem(first, margherita(), { options: [EXTRA_CHEESE, LARGE] });

    expect(second).toHaveLength(1);
  });
});

describe("changing and removing lines", () => {
  it("sets a quantity by the line's key", () => {
    const lines = addItem([], margherita());
    const key = lines[0]?.key ?? "";

    expect(setQuantity(lines, key, 4)[0]?.quantity).toBe(4);
  });

  it("removes the line when the quantity drops to zero", () => {
    const lines = addItem([], margherita());
    const key = lines[0]?.key ?? "";

    expect(setQuantity(lines, key, 0)).toHaveLength(0);
  });

  it("removes a line outright by key", () => {
    const lines = addItem(addItem([], margherita()), diavola());
    const remaining = removeItem(lines, lines[0]?.key ?? "");

    expect(remaining.map((line) => line.name)).toEqual(["Diavola"]);
  });

  it("returns a new array and leaves the one it was given untouched", () => {
    const before = addItem([], margherita());
    const after = setQuantity(before, before[0]?.key ?? "", 3);

    expect(after).not.toBe(before);
    expect(before[0]?.quantity).toBe(1);
  });
});

describe("line subtotal", () => {
  it("adds the options to the unit price before multiplying", () => {
    const lines = addItem([], margherita(), { options: [EXTRA_CHEESE], quantity: 2 });

    // (149.00 + 25.00) * 2
    expect(lineSubtotal(lines[0] as CartLine)).toBe("348.00");
  });

  it("includes a size whose price is zero", () => {
    const included = { label: "Chica", priceDelta: "0.00" };
    const lines = addItem([], margherita(), { options: [included] });

    expect(lineSubtotal(lines[0] as CartLine)).toBe("149.00");
  });
});

describe("totals", () => {
  it("adds tax to the subtotal and counts the items", () => {
    const lines = addItem(addItem([], margherita(), { quantity: 2 }), diavola());
    const t = totals(lines, 16);

    expect(t.subtotal).toBe("487.00");
    expect(t.tax).toBe("77.92");
    expect(t.total).toBe("564.92");
    expect(t.itemCount).toBe(3);
  });

  it("applies the discount before tax, so tax is on what the customer pays", () => {
    const lines = addItem([], margherita());
    const t = totals(lines, 16, { discountPercent: 10 });

    // 149.00 less 14.90 = 134.10; tax 16% of 134.10 = 21.456 -> 21.46
    expect(t.discount).toBe("14.90");
    expect(t.tax).toBe("21.46");
    expect(t.total).toBe("155.56");
  });

  it("caps the discount at the maximum, whatever is asked", () => {
    const lines = addItem([], margherita());
    const capped = totals(lines, 0, { discountPercent: 90 });
    const atCap = totals(lines, 0, { discountPercent: MAX_DISCOUNT_PERCENT });

    expect(capped.discount).toBe(atCap.discount);
    expect(capped.total).toBe("104.30");
  });

  it("refuses a negative discount rather than adding money to the ticket", () => {
    const lines = addItem([], margherita());

    expect(totals(lines, 0, { discountPercent: -5 }).total).toBe("149.00");
  });

  it("taxes nothing on the tip", () => {
    const lines = addItem([], margherita());
    const t = totals(lines, 16, { tipPercent: 10 });

    // tax 23.84 on 149.00; tip 10% of 149.00 = 14.90
    expect(t.tip).toBe("14.90");
    expect(t.total).toBe("187.74");
  });

  it("rounds the tax once on the whole subtotal, not per line", () => {
    const a = addItem([], { ...margherita(), price: "0.10" }, { quantity: 1 });
    const b = addItem(
      a,
      { ...margherita(), id: 999, name: "Extra", price: "0.10" },
      { quantity: 1 },
    );

    // 0.20 at 16% = 0.032 -> 0.03; per line would have been 0.02 + 0.02 = 0.04
    expect(totals(b, 16).tax).toBe("0.03");
  });

  it("returns zeros for an empty ticket", () => {
    const t = totals([], 16);

    expect(t).toEqual({
      subtotal: "0.00",
      discount: "0.00",
      tax: "0.00",
      tip: "0.00",
      total: "0.00",
      itemCount: 0,
    });
  });
});
