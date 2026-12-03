/* Tests des centièmes : conversion exacte, sans nombre à virgule */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { formatCenti, parseCenti, toCenti } from "./centi";
import { MAX_CENTI } from "./schemas/common";

describe("toCenti", () => {
  it("accepte un entier valide", () => expect(toCenti(450)).toBe(450));
  it("refuse un nombre à virgule ou négatif", () => {
    expect(() => toCenti(4.5)).toThrow();
    expect(() => toCenti(-1)).toThrow();
  });
});

describe("parseCenti", () => {
  it.each([
    ["4", 400],
    ["4,5", 450],
    ["4.5", 450],
    ["4,50", 450],
    ["5,25", 525],
    ["4,35", 435], // piège classique : 4.35 * 100 = 434.99999999999994
    ["0,05", 5],
    ["0", 0],
    ["  6  ", 600],
    ["10000", MAX_CENTI],
  ])("« %s » → %d", (input, expected) => expect(parseCenti(input)).toBe(expected));
  it.each(["", ",5", "4,", "4,555", "-4", "+4", "4e2", "4 5", "4,5,0", "quatre", "10001", "123456", "99999", "Infinity", "NaN"])(
    "refuse « %s »",
    (input) => expect(parseCenti(input)).toBeUndefined(),
  );
  it("propriété : formatCenti puis parseCenti redonne la même valeur", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_CENTI }), fc.constantFrom(",", "."), (n, sep) =>
        parseCenti(formatCenti(toCenti(n), { separator: sep })) === n,
      ),
    );
  });
});

describe("formatCenti", () => {
  it.each([
    [450, "4,5"],
    [400, "4"],
    [525, "5,25"],
    [5, "0,05"],
    [0, "0"],
    [600, "6"],
  ])("%d → « %s »", (n, expected) => expect(formatCenti(toCenti(n))).toBe(expected));
  it("respecte le séparateur et le nombre minimal de décimales", () => {
    expect(formatCenti(toCenti(450), { separator: "." })).toBe("4.5");
    expect(formatCenti(toCenti(400), { minDecimals: 1 })).toBe("4,0");
    expect(formatCenti(toCenti(450), { minDecimals: 2 })).toBe("4,50");
    expect(formatCenti(toCenti(525), { minDecimals: 1 })).toBe("5,25");
  });
});
