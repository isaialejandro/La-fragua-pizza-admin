import { describe, expect, it } from "vitest";

import { changeDue, fromCents, lineTotal, sumCents, taxOf, toCents } from "./money";

describe("toCents", () => {
  it("reads the decimal strings the API sends", () => {
    expect(toCents("12.50")).toBe(1250);
    expect(toCents("0.07")).toBe(7);
    expect(toCents("1")).toBe(100);
    expect(toCents("1.5")).toBe(150);
    expect(toCents("-3.25")).toBe(-325);
  });

  it("refuses anything that is not a money string", () => {
    /** A silent 0 inside a total is worse than a crash in a test. */
    for (const bad of ["", "abc", "1.234", "1,50", "$2.00", "1e3"]) {
      expect(() => toCents(bad)).toThrow(RangeError);
    }
  });
});

describe("fromCents", () => {
  it("always writes two decimal places", () => {
    expect(fromCents(1250)).toBe("12.50");
    expect(fromCents(7)).toBe("0.07");
    expect(fromCents(0)).toBe("0.00");
    expect(fromCents(-325)).toBe("-3.25");
  });

  it("round-trips every value toCents produced", () => {
    for (const value of ["0.00", "0.01", "9.99", "1234.05", "-7.50"]) {
      expect(fromCents(toCents(value))).toBe(value);
    }
  });
});

describe("totals", () => {
  it("adds the cents that float arithmetic gets wrong", () => {
    // 0.1 + 0.2 as floats is 0.30000000000000004.
    const total = sumCents([toCents("0.10"), toCents("0.20")]);

    expect(fromCents(total)).toBe("0.30");
  });

  it("holds exactly over a long ticket", () => {
    const line = toCents("3.33");
    expect(fromCents(sumCents(Array.from({ length: 100 }, () => line)))).toBe("333.00");
  });

  it("multiplies a line by its quantity", () => {
    expect(fromCents(lineTotal(toCents("89.50"), 3))).toBe("268.50");
    expect(lineTotal(toCents("10.00"), 0)).toBe(0);
  });
});

describe("taxOf", () => {
  it("applies the rate to the whole subtotal, rounded half up", () => {
    expect(fromCents(taxOf(toCents("100.00"), 16))).toBe("16.00");
    expect(fromCents(taxOf(toCents("0.10"), 16))).toBe("0.02");
  });

  it("is computed once on the subtotal, not per line", () => {
    /** Three lines of 0.10: per-line tax rounds to 0.06, which is a cent off
     * what the card terminal will charge. */
    const perLine = 3 * taxOf(toCents("0.10"), 16);
    const onSubtotal = taxOf(toCents("0.30"), 16);

    expect(fromCents(perLine)).toBe("0.06");
    expect(fromCents(onSubtotal)).toBe("0.05");
  });
});

describe("changeDue", () => {
  it("is negative when the customer is short", () => {
    expect(changeDue(toCents("50.00"), toCents("64.00"))).toBe(-1400);
  });

  it("is exact when they pay to the cent", () => {
    expect(changeDue(toCents("64.00"), toCents("64.00"))).toBe(0);
  });
});
