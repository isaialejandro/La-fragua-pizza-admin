import { describe, expect, it } from "vitest";

import { capitalizeFirst, capitalizeWords } from "./text";

describe("capitalising names", () => {
  it.each([
    ["aceite de oliva", "Aceite de oliva"],
    ["  ñame", "  Ñame"],
    ["5 stagioni", "5 stagioni"],
    ["", ""],
    ["McCormick", "McCormick"],
  ])("gives a thing a leading capital: %j", (typed, expected) => {
    expect(capitalizeFirst(typed)).toBe(expected);
  });

  it("gives a person one on every word", () => {
    expect(capitalizeWords("josé ángel pérez")).toBe("José Ángel Pérez");
  });
});
