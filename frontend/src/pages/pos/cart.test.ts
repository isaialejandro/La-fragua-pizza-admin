import { describe, expect, it } from "vitest";

import { MENU } from "@/mock/shop";
import { addItem, lineSubtotal, removeItem, setQuantity, totals, type CartLine } from "./cart";

/**
 * Found by name, and asserted to exist: indexing the fixture gives
 * `MenuItem | undefined` under `noUncheckedIndexedAccess`, and a test that
 * silently runs against `undefined` proves nothing.
 */
function menuItem(name: string) {
  const item = MENU.find((candidate) => candidate.name === name);
  if (!item) throw new Error(`fixture has no item named ${name}`);
  return item;
}

const margherita = menuItem("Margherita");
const diavola = menuItem("Diavola");

describe("addItem", () => {
  it("puts a first item on the ticket", () => {
    const lines = addItem([], margherita);

    expect(lines).toEqual([
      { itemId: margherita.id, name: "Margherita", unitPrice: "149.00", quantity: 1 },
    ]);
  });

  it("raises the quantity instead of repeating the line", () => {
    /** A ticket with the same pizza on three rows cannot be read back aloud. */
    const lines = addItem(addItem(addItem([], margherita), margherita), margherita);

    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe(3);
  });

  it("keeps different items as separate lines, in the order added", () => {
    const lines = addItem(addItem([], diavola), margherita);

    expect(lines.map((line) => line.name)).toEqual(["Diavola", "Margherita"]);
  });

  it("leaves the ticket it was given untouched", () => {
    const before: CartLine[] = addItem([], margherita);
    addItem(before, margherita);

    expect(before[0]?.quantity).toBe(1);
  });
});

describe("setQuantity", () => {
  it("sets the quantity of one line only", () => {
    const lines = setQuantity(addItem(addItem([], margherita), diavola), margherita.id, 4);

    expect(lines.find((line) => line.itemId === margherita.id)?.quantity).toBe(4);
    expect(lines.find((line) => line.itemId === diavola.id)?.quantity).toBe(1);
  });

  it("removes the line at zero rather than keeping an empty row", () => {
    const lines = setQuantity(addItem([], margherita), margherita.id, 0);

    expect(lines).toEqual([]);
  });

  it("removes the line for a negative quantity too", () => {
    expect(setQuantity(addItem([], margherita), margherita.id, -2)).toEqual([]);
  });

  it("ignores an item that is not on the ticket", () => {
    const lines = addItem([], margherita);

    expect(setQuantity(lines, 9999, 5)).toEqual(lines);
  });
});

describe("removeItem", () => {
  it("takes one line off and leaves the rest", () => {
    const lines = removeItem(addItem(addItem([], margherita), diavola), margherita.id);

    expect(lines.map((line) => line.name)).toEqual(["Diavola"]);
  });
});

describe("lineSubtotal", () => {
  it("multiplies the price by the quantity", () => {
    const [line] = setQuantity(addItem([], margherita), margherita.id, 3);

    expect(lineSubtotal(line!)).toBe("447.00");
  });
});

describe("totals", () => {
  it("is all zeroes for an empty ticket", () => {
    expect(totals([], 16)).toEqual({
      subtotal: "0.00",
      tax: "0.00",
      total: "0.00",
      itemCount: 0,
    });
  });

  it("adds the lines, then the tax on the sum", () => {
    const lines = setQuantity(addItem(addItem([], margherita), diavola), margherita.id, 2);

    // 2 x 149.00 + 189.00 = 487.00; IVA 16% = 77.92
    expect(totals(lines, 16)).toEqual({
      subtotal: "487.00",
      tax: "77.92",
      total: "564.92",
      itemCount: 3,
    });
  });

  it("counts units, not lines", () => {
    const lines = setQuantity(addItem([], margherita), margherita.id, 7);

    expect(totals(lines, 16).itemCount).toBe(7);
  });

  it("stays exact over a long ticket", () => {
    /** Thirty pizzas is a Saturday, not an edge case. */
    const lines = setQuantity(addItem([], margherita), margherita.id, 30);

    expect(totals(lines, 16).subtotal).toBe("4470.00");
    expect(totals(lines, 16).total).toBe("5185.20");
  });

  it("applies a zero rate without inventing a cent", () => {
    const lines = addItem([], margherita);

    expect(totals(lines, 0)).toMatchObject({ tax: "0.00", total: "149.00" });
  });
});
