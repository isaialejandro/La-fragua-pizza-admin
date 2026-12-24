import { describe, expect, it } from "vitest";

import { formatUnitMoney } from "./format";
import { shiftDecimal } from "./units";

describe("shiftDecimal", () => {
  it.each([
    ["5", 3, "5000"],
    ["5000.000", -3, "5"],
    ["0.028550", 3, "28.55"],
    ["28.55", -3, "0.02855"],
    ["1", -3, "0.001"],
    ["0.0000", 3, "0"],
    ["99999999999.999", -3, "99999999.999999"],
    ["120", 0, "120"],
  ])("moves %s by %i places to %s", (value, places, expected) => {
    expect(shiftDecimal(value, places)).toBe(expected);
  });

  it("leaves what is not a positive number alone", () => {
    expect(shiftDecimal("", 3)).toBe("");
    expect(shiftDecimal("-1", 3)).toBe("-1");
    expect(shiftDecimal("1,5", 3)).toBe("1,5");
  });
});

describe("formatUnitMoney", () => {
  it("shows at least cents and keeps the places a cost per gram needs", () => {
    expect(formatUnitMoney("120")).toBe("$120.00");
    expect(formatUnitMoney("0.028550")).toBe("$0.02855");
    expect(formatUnitMoney("1234.500000")).toBe("$1,234.50");
  });
});
