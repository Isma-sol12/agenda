/* Tests du calcul complet d'une année : nombre libre de périodes, oracle indépendant, propriétés */
import { describe, expect, it } from "vitest";

/** Délai des tests de propriétés : la CI (avec couverture) est plus lente qu'un poste local. */
const PROPERTY_TIMEOUT = 60_000;
import fc from "fast-check";
import { computeYear, type YearInput } from "./year";
import { EngineInputError, type AverageResult, type GradeInput } from "./averages";
import { compare, toInteger } from "./fraction";
import { rules } from "../../../tests/fixtures/grading-rules";
import { rulesAndYearArb, toOracleRules } from "../../../tests/fixtures/grading-arbitraries";
import { oracleYear, sameValue, type OracleLevel } from "../../../tests/oracle/grades-oracle";
import type { Centi } from "../../domain/schemas/common";

const g = (value: number, weight = 100): GradeInput => ({ value: value as Centi, weight: weight as Centi });
const c = (n: number) => n as Centi;
const R = rules();
const rounded = (a: AverageResult | null | undefined) => (a == null ? null : toInteger(a.rounded));
const RUNS = { numRuns: 1000 };

function sameLevel(engine: AverageResult | null | undefined, oracle: OracleLevel | null | undefined): boolean {
  if (engine == null || oracle == null) return engine == null && oracle == null;
  return sameValue(oracle.exact, engine.exact) && sameValue(oracle.rounded, engine.rounded);
}

describe("computeYear : exemples", () => {
  it.each([
    // nombre de périodes, note annuelle attendue (notes 4 et 5 en alternance, une par période)
    [1, 400], // 4
    [2, 450], // (4 + 5)/2 = 4,5
    [3, 430], // (4 + 5 + 4)/3 = 4,333… → 4,3
    [6, 450],
    [12, 450],
  ])("nombre de périodes libre : %d période(s) → note annuelle %d", (count, expected) => {
    const input: YearInput = {
      periodWeights: Array.from({ length: count }, () => c(100)),
      subjects: [{ key: "maths", weight: c(100), gradesByPeriod: Array.from({ length: count }, (_, i) => [g(i % 2 === 0 ? 400 : 500)]) }],
    };
    const result = computeYear(input, R);
    expect(result.subjects[0]?.periods).toHaveLength(count);
    expect(result.generalByPeriod).toHaveLength(count);
    expect(rounded(result.subjects[0]?.annual)).toBe(expected);
  });
  it("trois périodes de poids inégaux, avec une période sans note", () => {
    const input: YearInput = {
      periodWeights: [c(100), c(200), c(100)],
      subjects: [{ key: "maths", weight: c(100), gradesByPeriod: [[g(400)], [], [g(550)]] }],
    };
    expect(rounded(computeYear(input, R).subjects[0]?.annual)).toBe(480); // (4 + 5,5)/2 = 4,75 → 4,8 (période vide ignorée)
    expect(computeYear(input, rules({ aggregation: { emptyPeriod: "noResult" } })).subjects[0]?.annual).toBeNull();
  });
  it("matière sans aucune note : null partout, ignorée dans la générale (ou générale impossible selon la règle)", () => {
    const input: YearInput = {
      periodWeights: [c(100), c(100)],
      subjects: [
        { key: "maths", weight: c(100), gradesByPeriod: [[g(500)], [g(450)]] },
        { key: "dessin", weight: c(100), gradesByPeriod: [[], []] },
      ],
    };
    const result = computeYear(input, R);
    expect(result.subjects[1]).toEqual({ key: "dessin", periods: [null, null], annual: null });
    expect(rounded(result.general)).toBe(480);
    expect(result.generalByPeriod.map(rounded)).toEqual([500, 450]);
    const strict = computeYear(input, rules({ aggregation: { emptySubject: "noResult" } }));
    expect(strict.general).toBeNull();
  });
  it("année sans aucune matière : tout est null", () => {
    expect(computeYear({ periodWeights: [c(100)], subjects: [] }, R)).toEqual({ subjects: [], generalByPeriod: [null], general: null });
  });
  it.each([
    ["aucune période", { periodWeights: [], subjects: [] }, "noPeriods"],
    ["matière en double", { periodWeights: [c(100)], subjects: [{ key: "a", weight: c(100), gradesByPeriod: [[]] }, { key: "a", weight: c(100), gradesByPeriod: [[]] }] }, "duplicateSubject"],
    ["notes pour un mauvais nombre de périodes", { periodWeights: [c(100), c(100)], subjects: [{ key: "a", weight: c(100), gradesByPeriod: [[]] }] }, "periodCountMismatch"],
  ] as const)("refuse : %s", (_, input, code) => {
    expect(() => computeYear(input as YearInput, R)).toThrow(EngineInputError);
    expect(() => computeYear(input as YearInput, R)).toThrow(expect.objectContaining({ code }));
  });
});

describe("computeYear : propriétés (fast-check, 1 000 tirages chacune)", () => {
  it("résultat identique à l'oracle indépendant, à tous les niveaux et pour toutes les règles", () => {
    fc.assert(
      fc.property(rulesAndYearArb(), ({ rules: r, year }) => {
        const engine = computeYear(year, r);
        const oracle = oracleYear(
          year.periodWeights.map(Number),
          year.subjects.map((s) => ({ weight: s.weight, gradesByPeriod: s.gradesByPeriod.map((gs) => gs.map((x) => ({ value: x.value, weight: x.weight }))) })),
          toOracleRules(r),
        );
        return (
          engine.subjects.every((s, i) => sameLevel(s.annual, oracle.subjects[i]?.annual) && s.periods.every((p, j) => sameLevel(p, oracle.subjects[i]?.periods[j]))) &&
          engine.generalByPeriod.every((p, i) => sameLevel(p, oracle.generalByPeriod[i])) &&
          sameLevel(engine.general, oracle.general)
        );
      }),
      RUNS,
    );
  }, PROPERTY_TIMEOUT);

  it("ordre indifférent : mélanger les notes et les matières ne change aucune moyenne", () => {
    fc.assert(
      fc.property(rulesAndYearArb(6), fc.integer(), ({ rules: r, year }, seed) => {
        const shuffle = <T,>(list: readonly T[]) => [...list].map((x, i) => ({ x, k: (seed * 31 + i * 17) % 101 })).sort((a, b) => a.k - b.k).map((e) => e.x);
        const shuffled: YearInput = {
          periodWeights: year.periodWeights,
          subjects: shuffle(year.subjects).map((s) => ({ ...s, gradesByPeriod: s.gradesByPeriod.map((gs) => shuffle(gs)) })),
        };
        const a = computeYear(year, r);
        const b = computeYear(shuffled, r);
        const byKey = (res: typeof a) => new Map(res.subjects.map((s) => [s.key, s]));
        const ka = byKey(a);
        const kb = byKey(b);
        return JSON.stringify(a.general, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v)) ===
          JSON.stringify(b.general, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v)) &&
          [...ka.keys()].every((k) => sameAnnual(ka.get(k)?.annual, kb.get(k)?.annual));
      }),
      RUNS,
    );
  }, PROPERTY_TIMEOUT);

  it("bornes : chaque moyenne arrondie reste entre la note la plus basse et la plus haute", () => {
    // Avec des notes au demi-point et des arrondis dont le pas divise le demi-point
    const halfPoint = rulesAndYearArb(6).filter(
      ({ rules: r }) => r.scale.step === 50 && [r.rounding.period, r.rounding.annual, r.rounding.general].every((x) => x.step === "none" || 50 % x.step === 0),
    );
    fc.assert(
      fc.property(halfPoint, ({ rules: r, year }) => {
        const all = year.subjects.flatMap((s) => s.gradesByPeriod.flat().map((x) => x.value));
        if (all.length === 0) return true;
        const lo = Math.min(...all);
        const hi = Math.max(...all);
        const res = computeYear(year, r);
        const levels = [...res.subjects.flatMap((s) => [...s.periods, s.annual]), ...res.generalByPeriod, res.general];
        return levels.every((l) => l === null || (l.rounded.num >= BigInt(lo) * l.rounded.den && l.rounded.num <= BigInt(hi) * l.rounded.den));
      }),
      { numRuns: 300 },
    );
  }, PROPERTY_TIMEOUT);

  it("monotonie : remplacer une note par une meilleure ne fait jamais baisser une moyenne", () => {
    fc.assert(
      fc.property(rulesAndYearArb(6), fc.nat(), fc.nat(), ({ rules: r, year }, i, j) => {
        const subjects = year.subjects.filter((s) => s.gradesByPeriod.some((gs) => gs.length > 0));
        const s = subjects[i % Math.max(subjects.length, 1)];
        if (s === undefined) return true;
        const p = s.gradesByPeriod.findIndex((gs) => gs.length > 0);
        const grades = s.gradesByPeriod[p] ?? [];
        const k = j % grades.length;
        const better: YearInput = {
          ...year,
          subjects: year.subjects.map((x) =>
            x.key !== s.key ? x : { ...x, gradesByPeriod: x.gradesByPeriod.map((gs, pi) => (pi !== p ? gs : gs.map((gr, gi) => (gi === k ? { ...gr, value: r.scale.max } : gr)))) },
          ),
        };
        const a = computeYear(year, r);
        const b = computeYear(better, r);
        const notLower = (x: AverageResult | null | undefined, y: AverageResult | null | undefined) => x == null || y == null || compare(x.rounded, y.rounded) <= 0;
        const sa = a.subjects.find((x) => x.key === s.key);
        const sb = b.subjects.find((x) => x.key === s.key);
        return notLower(sa?.periods[p], sb?.periods[p]) && notLower(sa?.annual, sb?.annual) && notLower(a.general, b.general);
      }),
      RUNS,
    );
  }, PROPERTY_TIMEOUT);
});

function sameAnnual(a: AverageResult | null | undefined, b: AverageResult | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  return compare(a.exact, b.exact) === 0 && compare(a.rounded, b.rounded) === 0;
}
