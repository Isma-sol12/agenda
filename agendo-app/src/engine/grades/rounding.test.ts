/* Tests des arrondis réglementaires */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { applyRounding, roundToStep } from "./rounding";
import { compare, fraction, fromInteger, type Fraction } from "./fraction";
import { oracleRound } from "../../../tests/oracle/grades-oracle";
import type { RoundingMode } from "../../domain/schemas/grading";

const MODES: RoundingMode[] = ["halfUp", "halfDown", "halfEven", "down", "up"];
const c = (n: number, d = 1) => fraction(BigInt(n), BigInt(d));
const r = (x: Fraction, step: number, mode: RoundingMode) => Number(roundToStep(x, step, mode).num);

describe("les cinq cas du document d'architecture (dixième, halfUp)", () => {
  it.each([
    [425, 430],
    [445, 450],
    [495, 500],
    [395, 400],
    [505, 510],
  ])("%d centièmes → %d", (x, expected) => expect(r(c(x), 10, "halfUp")).toBe(expected));
  it("le calcul à virgule naïf se trompe là où le moteur est exact", () => {
    // Pièges réels de la virgule flottante : le moteur n'en utilise aucune
    expect((4.35).toFixed(1)).toBe("4.3");
    expect(r(c(435), 10, "halfUp")).toBe(440);
    expect((5.05).toFixed(1)).toBe("5.0");
    expect(r(c(505), 10, "halfUp")).toBe(510);
    expect(4.35 * 100).not.toBe(435);
  });
});

describe("sens de l'arrondi", () => {
  it.each([
    // x, halfUp, halfDown, halfEven, down, up (au dixième)
    [425, 430, 420, 420, 420, 430],
    [435, 440, 430, 440, 430, 440],
    [421, 420, 420, 420, 420, 430],
    [429, 430, 430, 430, 420, 430],
    [430, 430, 430, 430, 430, 430],
    [0, 0, 0, 0, 0, 0],
  ])("%d → halfUp %d · halfDown %d · halfEven %d · down %d · up %d", (x, hu, hd, he, dn, up) => {
    expect([r(c(x), 10, "halfUp"), r(c(x), 10, "halfDown"), r(c(x), 10, "halfEven"), r(c(x), 10, "down"), r(c(x), 10, "up")]).toEqual([hu, hd, he, dn, up]);
  });
  it("juste sous et juste sur la moitié (fractions)", () => {
    expect(r(c(4249999, 10000), 10, "halfUp")).toBe(420);
    expect(r(c(4250001, 10000), 10, "halfUp")).toBe(430);
    expect(r(c(4250001, 10000), 10, "halfDown")).toBe(430);
    expect(r(c(1250, 3), 10, "halfUp")).toBe(420); // 4,1666…
  });
  it("autres pas : demi-point, unité", () => {
    expect(r(c(425), 50, "halfUp")).toBe(450);
    expect(r(c(424), 50, "halfUp")).toBe(400);
    expect(r(c(475), 50, "halfEven")).toBe(500); // 9,5 demi-points → 10 (pair)
    expect(r(c(425), 50, "halfEven")).toBe(400); // 8,5 demi-points → 8 (pair)
    expect(r(c(450), 100, "halfUp")).toBe(500);
  });
  it("refuse une valeur négative ou un pas invalide", () => {
    expect(() => roundToStep(c(-1), 10, "halfUp")).toThrow(RangeError);
    expect(() => roundToStep(c(1), 0, "halfUp")).toThrow(RangeError);
    expect(() => roundToStep(c(1), 2.5, "halfUp")).toThrow(RangeError);
  });
  it("« none » garde la valeur exacte", () => {
    expect(applyRounding(c(1250, 3), { step: "none", mode: "halfUp" })).toEqual(c(1250, 3));
    expect(applyRounding(c(425), { step: 10 as never, mode: "halfUp" })).toEqual(c(430));
  });
});

const value = fc.tuple(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 1, max: 100_000 })).map(([n, d]) => c(n, d));
const step = fc.constantFrom(1, 5, 10, 25, 50, 100);
const mode = fc.constantFrom(...MODES);
const RUNS = { numRuns: 1000 };

describe("propriétés (fast-check, 1 000 tirages chacune)", () => {
  it("même résultat que l'oracle indépendant", () => {
    fc.assert(
      fc.property(value, step, mode, (x, s, m) => {
        const [n, d] = oracleRound([x.num, x.den], { step: s, mode: m });
        return roundToStep(x, s, m).num * d === n;
      }),
      RUNS,
    );
  });
  it("résultat multiple du pas, à moins d'un pas de la valeur (moins d'un demi-pas pour les modes « half »)", () => {
    fc.assert(
      fc.property(value, step, mode, (x, s, m) => {
        const y = roundToStep(x, s, m);
        const diff = y.num * x.den - x.num; // (y − x) × den
        const abs = diff < 0n ? -diff : diff;
        const limit = BigInt(s) * x.den;
        const ok = m.startsWith("half") ? 2n * abs <= limit : abs < limit;
        return y.den === 1n && y.num % BigInt(s) === 0n && ok;
      }),
      RUNS,
    );
  });
  it("idempotent : arrondir une valeur déjà arrondie ne change rien", () => {
    fc.assert(fc.property(value, step, mode, (x, s, m) => compare(roundToStep(roundToStep(x, s, m), s, m), roundToStep(x, s, m)) === 0), RUNS);
  });
  it("croissant : une valeur plus grande ne s'arrondit jamais plus bas", () => {
    fc.assert(
      fc.property(value, value, step, mode, (a, b, s, m) => {
        const [lo, hi] = compare(a, b) <= 0 ? [a, b] : [b, a];
        return compare(roundToStep(lo, s, m), roundToStep(hi, s, m)) <= 0;
      }),
      RUNS,
    );
  });
  it("ordre des modes : down ≤ halfDown ≤ halfEven ≤ halfUp ≤ up", () => {
    fc.assert(
      fc.property(value, step, (x, s) => {
        const v = (["down", "halfDown", "halfEven", "halfUp", "up"] as const).map((m) => roundToStep(x, s, m));
        return v.every((y, i) => i === 0 || compare(v[i - 1] ?? y, y) <= 0);
      }),
      RUNS,
    );
  });
  it("les entiers multiples du pas sont inchangés", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 10_000 }), step, mode, (k, s, m) => compare(roundToStep(fromInteger(k * s), s, m), fromInteger(k * s)) === 0), RUNS);
  });
});
