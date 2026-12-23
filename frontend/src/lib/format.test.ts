import { describe, expect, it } from "vitest";

import { formatDecimalString, formatMoney, formatDay } from "./format";

describe("formatDecimalString", () => {
  it.each([
    ["25000.000", "25,000"],
    ["50000.000", "50,000"],
    ["1234567.500", "1,234,567.5"],
    ["0.0280", "0.028"],
    ["0.000", "0"],
    ["999.999", "999.999"],
    ["1000.000", "1,000"],
    ["-250.500", "-250.5"],
    ["-1234567.000", "-1,234,567"],
  ])("formats %s as %s", (input, expected) => {
    expect(formatDecimalString(input)).toBe(expected);
  });

  it.each([null, undefined, ""])("renders an em dash for %s", (input) => {
    expect(formatDecimalString(input)).toBe("—");
  });

  it("handles a value with no fractional part at all", () => {
    expect(formatDecimalString("42")).toBe("42");
  });

  it("never loses precision to a float round trip", () => {
    expect(formatDecimalString("0.300")).toBe("0.3");
    // Past Number.MAX_SAFE_INTEGER: a Number() conversion would corrupt this.
    expect(formatDecimalString("9007199254740993.001")).toBe("9,007,199,254,740,993.001");
    expect(formatDecimalString("0.1000000000000000055")).toBe("0.1000000000000000055");
  });
});

describe("formatMoney", () => {
  it.each([
    ["0.0280", "$0.02"],
    ["700.0000", "$700.00"],
    ["1234.5600", "$1,234.56"],
    ["5", "$5.00"],
    ["0", "$0.00"],
    ["1000000.0000", "$1,000,000.00"],
    ["-45.5000", "-$45.50"],
  ])("formats %s as %s", (input, expected) => {
    expect(formatMoney(input)).toBe(expected);
  });

  it.each([null, undefined, ""])("renders an em dash for %s", (input) => {
    expect(formatMoney(input)).toBe("—");
  });

  it("truncates rather than rounds the stored precision", () => {
    // 0.0299 must not become $0.03: a rounded column stops matching its own
    // printed total.
    expect(formatMoney("0.0299")).toBe("$0.02");
    expect(formatMoney("9.9999")).toBe("$9.99");
  });
});

describe("formatDay", () => {
  it("shows a date-only string without shifting the day", () => {
    expect(formatDay("2026-12-20", "es-MX")).toBe("20 dic");
    expect(formatDay("2026-12-20", "en-US", { weekday: "short" })).toBe("Sun");
  });
});
