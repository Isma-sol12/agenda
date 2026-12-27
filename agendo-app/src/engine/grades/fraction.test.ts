/* Tests des fractions exactes */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { add, compare, equals, fraction, fromInteger, isInteger, toInteger, weightedMean } from "./fraction";

describe("fraction", () => {
  it("réduit et normalise le signe", () => {
    expect(fraction(6n, 4n)).toEqual({ num: 3n, den: 2n });
    expect(fraction(3n, -6n)).toEqual({ num: -1n, den: 2n });
    expect(fraction(0n, 5n)).toEqual({ num: 0n, den: 1n });
    expect(fraction(-4n, 2n)).toEqual({ num: -2n, den: 1n });
    // Bug trouvé par fast-check : 0/−1 donnait un dénominateur négatif
    expect(fraction(0n, -1n)).toEqual({ num: 0n, den: 1n });
    expect(fraction(-3n, -6n)).toEqual({ num: 1n, den: 2n });
  });
  it("refuse un dénominateur nul", () => expect(() => fraction(1n, 0n)).toThrow(RangeError));
  it("fromInteger refuse un nombre non entier ou non sûr", () => {
    expect(fromInteger(450)).toEqual({ num: 450n, den: 1n });
    expect(() => fromInteger(4.5)).toThrow(RangeError);
    expect(() => fromInteger(2 ** 53)).toThrow(RangeError);
  });
  it("addition, comparaison, égalité", () => {
    expect(add(fraction(1n, 3n), fraction(1n, 6n))).toEqual({ num: 1n, den: 2n });
    expect(compare(fraction(1n, 3n), fraction(1n, 2n))).toBe(-1);
    expect(compare(fraction(2n, 4n), fraction(1n, 2n))).toBe(0);
    expect(compare(fraction(2n, 3n), fraction(1n, 2n))).toBe(1);
    expect(equals(fraction(2n, 4n), fraction(1n, 2n))).toBe(true);
  });
  it("conversion en entier uniquement si la fraction est entière", () => {
    expect(isInteger(fraction(860n, 2n))).toBe(true);
    expect(toInteger(fraction(860n, 2n))).toBe(430);
    expect(isInteger(fraction(1n, 3n))).toBe(false);
    expect(() => toInteger(fraction(1n, 3n))).toThrow(RangeError);
  });
  it("moyenne pondérée exacte, null si vide", () => {
    expect(weightedMean([])).toBeNull();
    expect(weightedMean([{ value: fromInteger(400), weight: 1n }, { value: fromInteger(450), weight: 1n }])).toEqual({ num: 425n, den: 1n });
    expect(weightedMean([{ value: fromInteger(400), weight: 2n }, { value: fromInteger(450), weight: 1n }])).toEqual({ num: 1250n, den: 3n });
  });
  it("aucun dépassement même avec des valeurs gigantesques (BigInt)", () => {
    const huge = 10n ** 40n;
    const m = weightedMean([{ value: fraction(huge, 3n), weight: huge }, { value: fraction(1n, huge), weight: 1n }]);
    expect(m).not.toBeNull();
    expect(compare(m ?? fromInteger(0), fraction(huge, 4n))).toBe(1);
  });
  it("propriété : toujours irréductible, dénominateur positif", () => {
    fc.assert(
      fc.property(fc.bigInt(), fc.bigInt().filter((d) => d !== 0n), (n, d) => {
        const f = fraction(n, d);
        let a = f.num < 0n ? -f.num : f.num;
        let b = f.den;
        while (b !== 0n) [a, b] = [b, a % b];
        return f.den > 0n && (f.num === 0n ? f.den === 1n : a === 1n) && f.num * d === n * f.den;
      }),
      { numRuns: 1000 },
    );
  });
});
