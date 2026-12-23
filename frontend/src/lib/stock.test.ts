import { describe, expect, it } from "vitest";

import { inDisplayUnit, quantity } from "./stock";

describe("stock amounts", () => {
  it("reads base units as kilos, litres and pieces, keeping the sign", () => {
    expect(quantity("g", "1500.000")).toBe("1.5 kg");
    expect(quantity("ml", "-250.000")).toBe("-0.25 L");
    expect(quantity("each", "12.000")).toBe("12 pza");
    expect(inDisplayUnit("g", "1000.000")).toBe("1");
  });
});
